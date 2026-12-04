import type { LayerSpecification, RasterLayerSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";

import { forMapLibre, planSourceSwap, withoutAttribution } from "./sourceSwap";

/** The part of a MapLibre map the applier drives. Narrow so it can be faked in a test. */
export interface ApplierMap {
  setStyle(style: StyleSpecification): unknown;
  getSource(id: string): unknown;
  getLayer(id: string): unknown;
  addSource(id: string, source: SourceSpecification): unknown;
  removeSource(id: string): unknown;
  addLayer(layer: LayerSpecification, beforeId?: string): unknown;
  removeLayer(id: string): unknown;
  setPaintProperty(layerId: string, name: string, value: unknown): unknown;
  isSourceLoaded(id: string): boolean;
  on(type: "sourcedata", listener: () => void): unknown;
  off(type: "sourcedata", listener: () => void): unknown;
}

export interface StyleApplierOptions<T> {
  /** Called once `token`'s style is what the pane draws, so whatever describes the pane can follow. */
  onShown: (token: T) => void;
  /** True while a new Time loads behind the picture on screen, false once it is shown or dropped. */
  onPending?: (pending: boolean) => void;
  /**
   * Called as the map starts fetching a different picture, by restyling or by starting a swap.
   * What was learnt about the tiles so far describes the picture being replaced.
   */
  onReplace?: () => void;
  /**
   * How long to hold the old picture for a Time whose tiles never all arrive, as when the camera
   * keeps moving. Past it the swap happens anyway, torn, rather than leaving the pane stale.
   */
  timeoutMs?: number;
}

interface Pending<T> {
  /** The style loading, as built. */
  style: StyleSpecification;
  token: T;
  /** Appended to the ids of every source and layer it loads under. */
  suffix: string;
  sources: string[];
  layers: RasterLayerSpecification[];
  detach: () => void;
}

/**
 * Applies a pane's styles to its map, double-buffering a Time step.
 *
 * A Time step loads the new Time as a second source under an invisible copy of its raster layer,
 * directly beneath the one on screen. Only once every tile in view has arrived does the copy
 * become visible and the old layer go, in one task and so in one frame. A step made before that
 * drops the copy still loading and starts again from the picture on screen, so holding a key never
 * stacks up buffers, and stepping back to the picture on screen just drops it.
 *
 * The buffer's sources and layers need ids of their own while both exist, so the ids on the map
 * drift from the ids in the built style (`basemap` → `basemap~3`). A source's suffix is the one
 * thing remembered, and a raster layer takes its source's. Every style handed to `setStyle` is
 * renamed to the live ids first, which keeps MapLibre's diff as small as it was: a resampling change
 * after a Time step is still one paint property, not a reloaded source.
 */
export function createStyleApplier<T>(map: ApplierMap, options: StyleApplierOptions<T>) {
  const timeoutMs = options.timeoutMs ?? 8000;
  /** The style on screen, as built. */
  let shown: StyleSpecification | undefined;
  let pending: Pending<T> | undefined;
  const suffixes = new Map<string, string>();
  let generation = 0;

  const liveSource = (id: string) => id + (suffixes.get(id) ?? "");
  const liveLayer = (layer: LayerSpecification) => layer.id + ("source" in layer && typeof layer.source === "string" ? (suffixes.get(layer.source) ?? "") : "");

  function toLive(style: StyleSpecification): StyleSpecification {
    const stripped = forMapLibre(style);
    const sources: StyleSpecification["sources"] = {};
    for (const [id, source] of Object.entries(stripped.sources)) sources[liveSource(id)] = source;
    const layers = stripped.layers.map((layer) => {
      const renamed = { ...layer, id: liveLayer(layer) };
      if ("source" in layer && typeof layer.source === "string") (renamed as { source: string }).source = liveSource(layer.source);
      return renamed as LayerSpecification;
    });
    return { ...stripped, sources, layers };
  }

  function drop() {
    if (!pending) return;
    const { detach, layers, sources, suffix } = pending;
    detach();
    for (const layer of layers) if (map.getLayer(layer.id + suffix)) map.removeLayer(layer.id + suffix);
    for (const id of sources) if (map.getSource(id + suffix)) map.removeSource(id + suffix);
    pending = undefined;
    options.onPending?.(false);
  }

  function show(style: StyleSpecification, token: T) {
    shown = style;
    options.onShown(token);
  }

  function commit() {
    const done = pending;
    if (!done) return;
    done.detach();
    pending = undefined;
    // Old ids are worked out before the suffixes move on to the new ones.
    for (const layer of done.layers) {
      map.setPaintProperty(layer.id + done.suffix, "raster-opacity", layer.paint?.["raster-opacity"]);
      map.removeLayer(liveLayer(layer));
    }
    for (const id of done.sources) {
      map.removeSource(liveSource(id));
      suffixes.set(id, done.suffix);
    }
    options.onPending?.(false);
    show(done.style, done.token);
  }

  function startSwap(next: StyleSpecification, sources: string[], token: T) {
    drop();
    options.onReplace?.();
    const suffix = `~${++generation}`;
    for (const id of sources) map.addSource(id + suffix, withoutAttribution(next.sources[id]!));

    const layers = next.layers.filter((layer): layer is RasterLayerSpecification => layer.type === "raster" && sources.includes(layer.source));
    for (const layer of layers) {
      // Beneath the layer on screen and invisible: MapLibre still loads tiles for a layer at zero
      // opacity, and a transparent edge of the old picture (a geostationary disk, an EOX coverage
      // gap) must not let the new one show through early. The transition is pinned to zero because
      // `raster-opacity` animates by default: over 300 ms the commit faded the new Time in from
      // black, with the old one already gone.
      const paint = { ...layer.paint, "raster-opacity": 0, "raster-opacity-transition": { duration: 0, delay: 0 } };
      map.addLayer({ ...layer, id: layer.id + suffix, source: layer.source + suffix, paint }, liveLayer(layer));
    }

    const check = () => {
      if (sources.every((id) => map.isSourceLoaded(id + suffix))) commit();
    };
    map.on("sourcedata", check);
    const timer = setTimeout(commit, timeoutMs);
    pending = {
      style: next,
      token,
      suffix,
      sources,
      layers,
      detach: () => {
        map.off("sourcedata", check);
        clearTimeout(timer);
      },
    };
    options.onPending?.(true);
  }

  return {
    apply(next: StyleSpecification, token: T) {
      // The style already loading: keep waiting for it.
      if (pending && planSourceSwap(pending.style, next)?.length === 0) {
        pending.token = token;
        return;
      }

      const sources = planSourceSwap(shown, next);
      if (sources?.length === 0) {
        // Back to the picture on screen, or nothing it draws changed.
        drop();
        show(next, token);
        return;
      }
      if (sources?.every((id) => map.getSource(liveSource(id)) !== undefined)) {
        startSwap(next, sources, token);
        return;
      }

      // A setting changed while a Time loads lands here too, carrying the new Time's tiles, and
      // MapLibre then reloads the source with a flash. Rare enough to leave: avoiding it would mean
      // restyling the picture on screen first and starting the swap again.
      drop();
      options.onReplace?.();
      map.setStyle(toLive(next));
      show(next, token);
    },

    /** Stops listening. Leaves the map as it is, since it is about to be removed. */
    dispose() {
      pending?.detach();
      pending = undefined;
    },
  };
}
