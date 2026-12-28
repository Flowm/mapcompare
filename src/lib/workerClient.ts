/**
 * Calls functions in a Web Worker as if they were local, one promise per call.
 *
 * Declared against the slice of `Worker` it uses, so it can be tested against a fake. The worker is
 * started by the first call, so a page that never needs it never downloads it.
 */

export interface WorkerLike {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: { data: WorkerReply }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
  terminate(): void;
}

export interface WorkerCall {
  id: number;
  method: string;
  arg: unknown;
}

export type WorkerReply = { id: number; ok: true; value: unknown } | { id: number; ok: false; message: string };

/** The worker itself failed, not what it was asked to do. */
class WorkerStopped extends Error {}

const RETRY_MS = 1000;

export function createWorkerClient(start: () => WorkerLike) {
  let worker: WorkerLike | undefined;
  let nextId = 0;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

  /** A worker that failed to load or crashed answers nobody, so its callers are told and the next one starts another. */
  function fail(message: string) {
    worker?.terminate();
    worker = undefined;
    const waiting = [...pending.values()];
    pending.clear();
    for (const { reject } of waiting) reject(new WorkerStopped(message));
  }

  function running(): WorkerLike {
    if (worker) return worker;
    const started = start();
    started.addEventListener("message", ({ data }) => {
      const call = pending.get(data.id);
      if (!call) return;
      pending.delete(data.id);
      if (data.ok) call.resolve(data.value);
      else call.reject(new Error(data.message));
    });
    started.addEventListener("error", (event) => {
      if (worker === started) fail(event.message || "The worker stopped.");
    });
    worker = started;
    return started;
  }

  function ask<T>(method: string, arg: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = nextId++;
      const target = running();
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker has no origin to name
      target.postMessage({ id, method, arg } satisfies WorkerCall);
    });
  }

  /** Asks once more when the worker failed: a script lost to a dropped connection would leave a pane blank for good. */
  return async function call<T>(method: string, arg: unknown): Promise<T> {
    try {
      return await ask<T>(method, arg);
    } catch (error) {
      if (!(error instanceof WorkerStopped)) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      return ask<T>(method, arg);
    }
  };
}
