import { describe, expect, it, vi } from "vitest";

import { createWorkerClient, type WorkerCall, type WorkerLike, type WorkerReply } from "./workerClient";

function fakeWorker() {
  const calls: WorkerCall[] = [];
  const listeners = new Map<string, (event: never) => void>();
  const worker: WorkerLike = {
    postMessage: (message) => calls.push(message as WorkerCall),
    addEventListener: (type: string, listener: (event: never) => void) => listeners.set(type, listener),
    terminate: vi.fn(),
  };
  return {
    worker,
    calls,
    reply: (data: WorkerReply) => listeners.get("message")!({ data } as never),
    crash: (message: string) => listeners.get("error")!({ message } as never),
  };
}

describe("createWorkerClient", () => {
  it("starts no worker until something is asked of it, and then only one", () => {
    const fake = fakeWorker();
    const start = vi.fn(() => fake.worker);
    const call = createWorkerClient(start);
    expect(start).not.toHaveBeenCalled();
    void call("tile", 1);
    void call("tile", 2);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("gives each caller its own answer, in whatever order they come", async () => {
    const fake = fakeWorker();
    const call = createWorkerClient(() => fake.worker);
    const a = call("tile", "a");
    const b = call("tile", "b");
    fake.reply({ id: fake.calls[1]!.id, ok: true, value: "B" });
    fake.reply({ id: fake.calls[0]!.id, ok: false, message: "no such tile" });
    await expect(b).resolves.toBe("B");
    await expect(a).rejects.toThrow("no such tile");
  });

  it("asks another worker once more when one fails to load or crashes", async () => {
    vi.useFakeTimers();
    try {
      const workers = [fakeWorker(), fakeWorker(), fakeWorker()];
      const start = vi.fn(() => workers[start.mock.calls.length - 1]!.worker);
      const call = createWorkerClient(start);
      const answered = call("tile", "a");
      workers[0]!.crash("");
      expect(workers[0]!.worker.terminate).toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      workers[1]!.reply({ id: workers[1]!.calls[0]!.id, ok: true, value: "A" });
      await expect(answered).resolves.toBe("A");

      const lost = call("tile", "b").catch((error: unknown) => error);
      workers[1]!.crash("out of memory");
      await vi.advanceTimersByTimeAsync(1000);
      workers[2]!.crash("out of memory");
      expect(await lost).toMatchObject({ message: "out of memory" });
      expect(start).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
