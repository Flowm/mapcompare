import { cogProtocol } from "@geomatico/maplibre-cog-protocol";
import { GeoTIFFImage, writeArrayBuffer } from "geotiff";
import { afterEach, describe, expect, it, vi } from "vitest";

import { shareDecodedBlocks } from "./cogBlocks";

/** The whole Web Mercator world in 512 px, so its four quarters are the tiles of zoom 1. */
const SIZE = 512;
const EXTENT = 20037508.342789244;
const COG = writeArrayBuffer(new Uint8Array(SIZE * SIZE * 3).fill(120), {
  width: SIZE,
  height: SIZE,
  SamplesPerPixel: 3,
  BitsPerSample: [8, 8, 8],
  PhotometricInterpretation: 2,
  ModelPixelScale: [(2 * EXTENT) / SIZE, (2 * EXTENT) / SIZE, 0],
  ModelTiepoint: [0, 0, 0, -EXTENT, EXTENT, 0],
  GTModelTypeGeoKey: 1,
  GTRasterTypeGeoKey: 1,
  ProjectedCSTypeGeoKey: 3857,
}) as ArrayBuffer;

function answer(_url: unknown, init?: RequestInit): Promise<Response> {
  const [, from, to] = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "") ?? [];
  const start = Number(from ?? 0);
  const end = Math.min(Number(to ?? COG.byteLength), COG.byteLength - 1);
  return Promise.resolve(new Response(COG.slice(start, end + 1), { status: 206, headers: { "content-range": `bytes ${start}-${end}/${COG.byteLength}` } }));
}

/** The protocol as it is installed, so these fail if an update moves what we rely on inside it. */
describe("the COG protocol", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("decodes a block once for the four tiles that read it", async () => {
    vi.stubGlobal("fetch", vi.fn(answer));
    vi.stubGlobal("ImageData", vi.fn());
    vi.stubGlobal("createImageBitmap", () => Promise.resolve({}));
    const decode = vi.spyOn(GeoTIFFImage.prototype, "getTileOrStrip");
    shareDecodedBlocks();
    const tiles = ["1/0/0", "1/1/0", "1/0/1", "1/1/1"];
    await Promise.all(tiles.map((tile) => cogProtocol({ url: `cog://https://s.test/a.tif/${tile}`, type: "image" })));
    const blocks = new Set(decode.mock.calls.map(([x, y]) => `${x}/${y}`));
    expect(decode).toHaveBeenCalled();
    expect(decode).toHaveBeenCalledTimes(blocks.size);
  });
});
