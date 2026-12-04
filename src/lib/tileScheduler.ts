/**
 * Runs tile work with a concurrency limit, wanted tiles in the order asked for, and turns abandoned
 * work into preloading instead of a backlog.
 *
 * Made for the COG protocol, which ignores MapLibre's abort signal. MapLibre holds one of its 16
 * image slots until a protocol's promise settles, so stepping quickly through a COG Layer's Times
 * filled every slot with tiles of Times already left behind, and the Time stopped on waited for
 * all of them. Here an aborted request settles at once, freeing MapLibre's slot, while its work
 * carries on at low priority: what it fetches and decodes lands in the protocol's own tile cache,
 * so a Time stepped through once is quick to come back to.
 *
 * Wanted work always runs before abandoned work. Wanted work runs oldest first: a pane loads more
 * than one Time at once while stepping (see `styleApplier.ts`), and the oldest is the next picture
 * it will show, so serving the newest first would hold every picture back until the last. Abandoned
 * work runs newest first, since the Times nearest the current one are the likeliest to come back to.
 */

export interface TileSchedulerOptions {
  /** How many tasks run at once. */
  concurrency: number;
  /** How many abandoned tasks may wait to run; past it the oldest are forgotten. */
  backgroundLimit: number;
}

interface Waiter {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

interface Job {
  key: string;
  task: () => Promise<unknown>;
  /** Who still wants the result. None means the job runs only to warm a cache. */
  waiter: Waiter | undefined;
  /** Higher runs first; renewed when an abandoned job is wanted again. */
  order: number;
}

const abortError = () => new DOMException("The tile is no longer needed.", "AbortError");

/** Frees what an unwanted result holds, such as a decoded ImageBitmap's memory. */
function release(value: unknown) {
  const data = (value as { data?: unknown } | undefined)?.data;
  if (data && typeof (data as { close?: unknown }).close === "function") (data as { close: () => void }).close();
}

export function createTileScheduler({ concurrency, backgroundLimit }: TileSchedulerOptions) {
  const queued: Job[] = [];
  let running = 0;
  let counter = 0;

  /** Wanted before abandoned; wanted oldest first, abandoned newest first. */
  const outranks = (a: Job, b: Job) => {
    const wanted = a.waiter !== undefined;
    if (wanted !== (b.waiter !== undefined)) return wanted;
    return wanted ? a.order < b.order : a.order > b.order;
  };

  function next(): Job | undefined {
    let best: Job | undefined;
    for (const job of queued) if (!best || outranks(job, best)) best = job;
    if (best) queued.splice(queued.indexOf(best), 1);
    return best;
  }

  function trimBackground() {
    const abandoned = queued.filter((job) => job.waiter === undefined);
    if (abandoned.length <= backgroundLimit) return;
    abandoned.sort((a, b) => a.order - b.order);
    for (const job of abandoned.slice(0, abandoned.length - backgroundLimit)) queued.splice(queued.indexOf(job), 1);
  }

  function pump() {
    while (running < concurrency) {
      const job = next();
      if (!job) return;
      running++;
      job
        .task()
        .then(
          (value) => (job.waiter ? job.waiter.resolve(value) : release(value)),
          (error: unknown) => job.waiter?.reject(error),
        )
        .finally(() => {
          running--;
          pump();
        });
    }
  }

  return {
    /**
     * Runs `task`, or joins an abandoned queued job with the same `key` rather than doing the work
     * twice. The promise rejects with an AbortError as soon as `signal` aborts; the task itself
     * still runs, unless it is forgotten first.
     */
    run<T>(key: string, task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const waiter: Waiter = { resolve: resolve as (value: unknown) => void, reject };
        const adopted = queued.find((job) => job.key === key && job.waiter === undefined);
        const job: Job = adopted ?? { key, task, waiter: undefined, order: 0 };
        job.order = ++counter;
        if (!adopted) queued.push(job);

        if (signal?.aborted) {
          reject(abortError());
        } else {
          job.waiter = waiter;
          signal?.addEventListener(
            "abort",
            () => {
              if (job.waiter !== waiter) return;
              job.waiter = undefined;
              reject(abortError());
              trimBackground();
            },
            { once: true },
          );
        }
        trimBackground();
        pump();
      });
    },

    /** For tests: how much is waiting and how much is running. */
    stats: () => ({ queued: queued.length, running }),
  };
}
