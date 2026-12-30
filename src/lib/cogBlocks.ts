import { GeoTIFFImage } from "geotiff";

type Block = ReturnType<GeoTIFFImage["getTileOrStrip"]>;

/**
 * Has the COG protocol decode a block once for all the tiles that read it at the same time.
 *
 * A GeoTIFF is stored in blocks, usually 512 px, and drawn in 256 px tiles, so four neighbouring
 * tiles read each block, and they are asked for together. Joining a decode that is still running is
 * nearly all there is to gain: also keeping the finished ones saves few more, for megabytes held.
 *
 * geotiff.js can cache its blocks, but the protocol neither asks it to nor lets us, so the method
 * they are read through is wrapped. The images are made anew for every read; their directory is not.
 * `geotiff` is a dependency of our own only for this, and must stay the version the protocol uses:
 * with two of them this wraps the wrong one, which the test catches.
 */
export function shareDecodedBlocks(): void {
  const running = new WeakMap<object, Map<string, Block>>();
  // oxlint-disable-next-line typescript/unbound-method -- called with its image below
  const decodeBlock = GeoTIFFImage.prototype.getTileOrStrip;
  GeoTIFFImage.prototype.getTileOrStrip = function (x, y, sample, ...rest) {
    const blocks = running.get(this.fileDirectory) ?? new Map<string, Block>();
    running.set(this.fileDirectory, blocks);
    const key = `${x}/${y}/${sample}`;
    const block = blocks.get(key) ?? decodeBlock.call(this, x, y, sample, ...rest).finally(() => blocks.delete(key));
    blocks.set(key, block);
    return block;
  };
}
