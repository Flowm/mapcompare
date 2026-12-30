import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";

import { getLayer } from "@/lib/layers/registry";
import { domainFromValues, latestTime, parseTime, resolveTime } from "@/lib/layers/time";

import { locatePicture, useMissingPictures } from "./useMissingPictures";
import { useTimeDomain } from "./useTimeDomain";

/** As an object store answers for a file it does not have. */
const gone = () => Promise.reject(Object.assign(new Error("403 from s.test"), { status: 403 }));

describe("locatePicture", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("takes a picture that is not there out of the Times, so a pane falls back to the one before", async () => {
    const found = domainFromValues(
      ["10", "11", "12"].map((h) => ({ time: `2026-12-28T${h}:00Z`, param: `stac://image/https://s.test/${h}.json` })),
      "minute",
    );
    const scope = effectScope();
    const { domain } = scope.run(() => useTimeDomain(ref(getLayer("satvis.georing")), { now: ref(new Date()), loadTimeDomain: () => Promise.resolve(found) }))!;
    await nextTick();
    const read = vi.fn(gone);
    const error: unknown = await locatePicture("stac://image/https://s.test/12.json", read).catch((e: unknown) => e);

    // Counted by `usePaneTiles` if it had a status, against the picture shown instead.
    expect(error).not.toHaveProperty("status");
    expect(read).toHaveBeenCalledTimes(1);
    if (domain.value.state !== "ready") throw new Error(domain.value.state);
    expect(latestTime(domain.value.domain)).toBe(parseTime("2026-12-28T11:00Z"));
    // Chosen by a link rather than followed: the pane says it shows another one.
    expect(resolveTime(domain.value.domain, "2026-12-28T12:00Z")).toMatchObject({ value: "stac://image/https://s.test/11.json", substitution: { requested: "2026-12-28T12:00Z" } });
    scope.stop();
  });

  it("tries again when the network failed, and keeps the Time", async () => {
    const read = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("https://s.test/a.tif");
    const located = locatePicture("stac://image/https://s.test/a.json", read);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(located).resolves.toBe("https://s.test/a.tif");
  });

  it("passes on what a service that stays down answered", async () => {
    const down = Object.assign(new Error("503 from s.test"), { status: 503 });
    const located = locatePicture("stac://image/https://s.test/b.json", () => Promise.reject(down)).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await located).toBe(down);
    expect(useMissingPictures().missing.value).not.toContain("stac://image/https://s.test/b.json");
  });
});
