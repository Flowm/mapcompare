import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, shallowRef } from "vue";

import { getLayer } from "@/lib/layers/registry";
import { domainFromValues, parseTime } from "@/lib/layers/time";

import { type Neighbours, useWarmNeighbours } from "./useWarmNeighbours";

const DOMAIN = domainFromValues(
  ["10", "11", "12", "13"].map((h) => ({ time: `2026-12-28T${h}:00Z`, param: `https://s.test/${h}.tif` })),
  "minute",
);
const at = (id: string, ...hours: string[]): Neighbours => ({ layer: getLayer(id)!, domain: DOMAIN, times: hours.map((h) => parseTime(`2026-12-28T${h}:00Z`)) });

describe("useWarmNeighbours", () => {
  const scope = effectScope();
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("warms the Times either side once stepping has settled, not the ones stepped past", async () => {
    const warm = vi.fn();
    const neighbours = shallowRef<Neighbours | undefined>(at("satvis.georing", "10", "12"));
    scope.run(() => useWarmNeighbours(neighbours, warm));
    vi.advanceTimersByTime(100);
    neighbours.value = at("satvis.georing", "11", "13");
    await nextTick();
    vi.advanceTimersByTime(499);
    expect(warm).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(warm.mock.calls.map(([value]) => value)).toStrictEqual(["https://s.test/11.tif", "https://s.test/13.tif"]);
    // One still finding its file when the pane moves on has no use for it any more.
    const signal = warm.mock.calls[0]![1] as AbortSignal;
    expect(signal.aborted).toBe(false);
    neighbours.value = undefined;
    await nextTick();
    expect(signal.aborted).toBe(true);
  });

  it("reads nothing for a pane that has gone", () => {
    const warm = vi.fn();
    const pane = effectScope();
    pane.run(() => useWarmNeighbours(shallowRef(at("satvis.georing", "10", "12")), warm));
    pane.stop();
    vi.advanceTimersByTime(1000);
    expect(warm).not.toHaveBeenCalled();
  });

  it("leaves Layers alone whose Times need nothing read first", () => {
    const warm = vi.fn();
    scope.run(() => useWarmNeighbours(shallowRef(at("gibs.goes.east", "10", "12")), warm));
    vi.advanceTimersByTime(1000);
    expect(warm).not.toHaveBeenCalled();
  });
});
