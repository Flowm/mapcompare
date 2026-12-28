import { getCogMetadata } from "@geomatico/maplibre-cog-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";

/** What `patches/@geomatico__maplibre-cog-protocol` adds, so that updating the package cannot lose it unnoticed. */
describe("a COG whose header could not be read", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("is asked for again the next time, not remembered as unreadable", async () => {
    const fetch = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetch);
    await expect(getCogMetadata("https://s.test/a.tif")).rejects.toThrow();
    const asked = fetch.mock.calls.length;
    await expect(getCogMetadata("https://s.test/a.tif")).rejects.toThrow();
    expect(fetch.mock.calls.length).toBeGreaterThan(asked);
  });

  it("is asked for again when it opened but its directory could not be read", async () => {
    // A TIFF's first bytes, putting its directory beyond the block they arrive in.
    const start = new Uint8Array(65536);
    new DataView(start.buffer).setUint32(0, 0x49492a00);
    new DataView(start.buffer).setUint32(4, 100_000, true);
    const asked: string[] = [];
    vi.stubGlobal("fetch", (_: string, init: { headers: { Range: string } }) => {
      asked.push(init.headers.Range);
      if (!init.headers.Range.startsWith("bytes=0-")) return Promise.reject(new Error("offline"));
      return Promise.resolve(new Response(start, { status: 206, headers: { "content-range": "bytes 0-65535/200000" } }));
    });
    await expect(getCogMetadata("https://s.test/b.tif")).rejects.toThrow();
    const first = [...asked];
    expect(first.length).toBeGreaterThan(1);
    await expect(getCogMetadata("https://s.test/b.tif")).rejects.toThrow();
    expect(asked).toStrictEqual([...first, ...first]);
  });
});
