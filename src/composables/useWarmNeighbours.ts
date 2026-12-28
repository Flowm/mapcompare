import { type Ref, watch } from "vue";

import { readCogMetadata } from "@/api/cog";
import { isStacAssetRef } from "@/lib/layers/discovery";
import { formatTime, type TimeDomain } from "@/lib/layers/time";
import type { Layer } from "@/lib/layers/types";

import { locatePicture } from "./useMissingPictures";

/** Leaves the network to the picture just asked for, and to whoever is still stepping. */
const SETTLE_MS = 500;

export interface Neighbours {
  layer: Layer;
  domain: TimeDomain;
  times: readonly (number | undefined)[];
}

/**
 * Reads what a COG needs before its first tile can be asked for: the STAC item naming it, then its
 * header and directory, about 130 kB one request after another. `value` is a Time's own, a COG's URL
 * or a reference to an item. Both are cached where drawing it looks, so asking twice costs nothing.
 */
function warmPicture(value: string, signal: AbortSignal): void {
  const url = isStacAssetRef(value) ? locatePicture(value) : Promise.resolve(value);
  // Only a head start: one that fails is asked for again, and reported, when it is drawn.
  url.then((cog) => (signal.aborted ? undefined : readCogMetadata(cog))).catch(() => {});
}

/**
 * Gets the pictures either side of the one shown ready to draw, so that a step waits for its tiles
 * and nothing else. Only for STAC Layers, whose every Time is a file with a header of its own to read
 * first: half of a step's time on the satvis mosaic. Other kinds ask for tiles straight away.
 */
export function useWarmNeighbours(neighbours: Ref<Neighbours | undefined>, warm: (value: string, signal: AbortSignal) => void = warmPicture): void {
  watch(
    neighbours,
    (at, _, onCleanup) => {
      if (at?.layer.kind !== "stac") return;
      const left = new AbortController();
      const settled = setTimeout(() => {
        for (const time of at.times) {
          const value = time === undefined ? undefined : at.domain.params?.get(formatTime(time, at.domain.precision));
          if (value !== undefined) warm(value, left.signal);
        }
      }, SETTLE_MS);
      onCleanup(() => {
        clearTimeout(settled);
        left.abort();
      });
    },
    { immediate: true },
  );
}
