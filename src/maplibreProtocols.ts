import { cogProtocol } from "@geomatico/maplibre-cog-protocol";
import { addProtocol, setMaxParallelImageRequests } from "maplibre-gl";

import { locatePicture } from "@/composables/useMissingPictures";
import { COG_PROTOCOL } from "@/lib/layers/buildStyle";
import { STAC_PROTOCOL } from "@/lib/layers/discovery";
import { createTileScheduler } from "@/lib/tileScheduler";

/**
 * Teaches MapLibre to read Cloud-Optimised GeoTIFFs, for the `cog` and `stac` Layer kinds.
 *
 * The general decoder (geotiff.js) rather than a pass-through of the file's own tiles: it reads
 * any Web Mercator COG, and the satvis mosaic's WebP-compressed tiles decode through the browser's
 * own image decoder. See docs/adr/0003.
 *
 * Imported for its side effect from main.ts, before any Map is constructed.
 */

/**
 * The protocol ignores MapLibre's abort signal, so tiles go through a scheduler that settles an
 * aborted request at once and finishes its work in the background, into the protocol's tile cache.
 * See `tileScheduler.ts`. Sixteen at once is what MapLibre itself allowed before.
 */
const scheduler = createTileScheduler({ concurrency: 16, backgroundLimit: 256 });

addProtocol(COG_PROTOCOL, (params, abortController) => {
  // The TileJSON is one small read the source cannot load without, so it is not queued.
  if (params.type !== "image") return cogProtocol(params);
  return scheduler.run(params.url, () => cogProtocol(params), abortController.signal);
});

/**
 * A STAC item is read as its source loads, here rather than in the pane, so a Time step stays one
 * source swap. The TileJSON that comes back names the COG itself, so its tiles never pass through
 * again.
 */
addProtocol(STAC_PROTOCOL, async (params) => cogProtocol({ ...params, url: `${COG_PROTOCOL}://${await locatePicture(params.url)}` }));

/**
 * MapLibre only hands a protocol as many tiles as it has image slots, and drops the rest of its
 * queue on abort. Raised so that every tile of a Time stepped through reaches the scheduler, which
 * now does the limiting for COGs, and so is preloaded. Other Layers' requests abort cleanly, so
 * more of them in flight costs nothing when a step abandons them.
 */
setMaxParallelImageRequests(64);
