import type { getCogMetadata } from "@geomatico/maplibre-cog-protocol";
import type { AddProtocolAction, RequestParameters } from "maplibre-gl";

import { createWorkerClient } from "@/lib/workerClient";

/**
 * Cloud-Optimised GeoTIFFs, read in a worker (`cog.worker.ts`) that the first one starts. The
 * decoder is most of 400 kB that a comparison of plain tile Layers never downloads.
 */

const call = createWorkerClient(() => new Worker(new URL("../cog.worker.ts", import.meta.url), { type: "module" }));

/** Answers one of MapLibre's requests for a COG: its TileJSON or one decoded tile. */
export function loadCog({ url, type }: RequestParameters): ReturnType<AddProtocolAction> {
  return call("load", { url, type });
}

export function readCogMetadata(url: string): ReturnType<typeof getCogMetadata> {
  return call("metadata", url);
}
