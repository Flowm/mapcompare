import { describe, expect, it, vi } from "vitest";

import { createTileScheduler } from "./tileScheduler";

/** A task that finishes when told to, recording that it started. */
function deferred(started: string[], key: string) {
  let finish!: (value: unknown) => void;
  const task = vi.fn(() => {
    started.push(key);
    return new Promise((resolve) => (finish = resolve));
  });
  return { task, finish: (value: unknown = key) => finish(value) };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createTileScheduler", () => {
  it("runs no more than its concurrency at once, wanted tiles in the order asked for", async () => {
    const started: string[] = [];
    const scheduler = createTileScheduler({ concurrency: 1, backgroundLimit: 10 });
    const a = deferred(started, "a");
    const b = deferred(started, "b");
    const c = deferred(started, "c");
    const done = Promise.all([scheduler.run("a", a.task), scheduler.run("b", b.task), scheduler.run("c", c.task)]);

    expect(started).toStrictEqual(["a"]);
    a.finish();
    await flush();
    expect(started).toStrictEqual(["a", "b"]);
    b.finish();
    await flush();
    c.finish();
    expect(await done).toStrictEqual(["a", "b", "c"]);
  });

  it("settles an aborted request at once, and runs its task afterwards to warm the cache", async () => {
    const started: string[] = [];
    const scheduler = createTileScheduler({ concurrency: 1, backgroundLimit: 10 });
    const blocker = deferred(started, "blocker");
    void scheduler.run("blocker", blocker.task);
    const old = deferred(started, "old");
    const controller = new AbortController();
    const abandoned = scheduler.run("old", old.task, controller.signal);
    const wanted = deferred(started, "wanted");
    const current = scheduler.run("wanted", wanted.task);

    controller.abort();
    await expect(abandoned).rejects.toMatchObject({ name: "AbortError" });

    blocker.finish();
    await flush();
    // Wanted work goes first even though the abandoned request is older.
    expect(started).toStrictEqual(["blocker", "wanted"]);
    wanted.finish();
    await expect(current).resolves.toBe("wanted");
    await flush();
    expect(started).toStrictEqual(["blocker", "wanted", "old"]);
  });

  it("joins abandoned queued work for the same tile instead of doing it twice", async () => {
    const started: string[] = [];
    const scheduler = createTileScheduler({ concurrency: 1, backgroundLimit: 10 });
    const blocker = deferred(started, "blocker");
    void scheduler.run("blocker", blocker.task);
    const controller = new AbortController();
    const first = deferred(started, "tile");
    scheduler.run("tile", first.task, controller.signal).catch(() => {});
    controller.abort();

    const again = scheduler.run("tile", vi.fn());
    blocker.finish();
    await flush();
    first.finish("pixels");
    await expect(again).resolves.toBe("pixels");
    expect(scheduler.stats()).toStrictEqual({ queued: 0, running: 0 });
  });

  it("forgets the oldest abandoned work past its limit", async () => {
    const started: string[] = [];
    const scheduler = createTileScheduler({ concurrency: 1, backgroundLimit: 1 });
    const blocker = deferred(started, "blocker");
    void scheduler.run("blocker", blocker.task);
    for (const key of ["one", "two"]) {
      const controller = new AbortController();
      scheduler.run(key, deferred(started, key).task, controller.signal).catch(() => {});
      controller.abort();
    }
    expect(scheduler.stats().queued).toBe(1);
    blocker.finish();
    await flush();
    expect(started).toStrictEqual(["blocker", "two"]);
  });

  it("frees an abandoned result nobody will use", async () => {
    const scheduler = createTileScheduler({ concurrency: 1, backgroundLimit: 10 });
    const close = vi.fn();
    const controller = new AbortController();
    scheduler.run("tile", () => Promise.resolve({ data: { close } }), controller.signal).catch(() => {});
    controller.abort();
    await flush();
    expect(close).toHaveBeenCalledOnce();
  });
});
