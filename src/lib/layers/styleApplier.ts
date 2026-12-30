import type { LayerSpecification, RasterLayerSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";

import { forMapLibre, planSourceSwap, withoutAttribution } from "./sourceSwap";

/** The part of a MapLibre map the applier drives. Narrow so it can be faked in a test. */
export interface ApplierMap {
  setStyle(style: StyleSpecification, options?: { diff: boolean }): unknown;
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
   * keeps moving or the service is down. Past it the swap happens anyway, torn, rather than leaving the pane stale.
   */
  timeoutMs?: number;
  /**
   * How many Times may load behind the picture at once. One means a new step always abandons the
   * Time still loading, so stepping faster than tiles arrive shows nothing until the steps stop.
   */
  maxBuffers?: number;
}

/** One Time loading behind the picture on screen. */
interface Buffer<T> {
  /** The style loading, as built. */
  style: StyleSpecification;
  token: T;
  /** Appended to the ids of every source and layer it loads under. */
  suffix: string;
  sources: string[];
  layers: RasterLayerSpecification[];
  clearTimer: () => void;
}

/**
 * Applies a pane's styles to its map, buffering a Time step.
 *
 * A Time step loads the new Time as another source under an invisible copy of its raster layer,
 * beneath the one on screen. Only once every tile in view has arrived does the copy become visible
 * and the old layer go, in one task and so in one frame.
 *
 * Several Times can load at once, so stepping faster than tiles arrive still moves the picture
 * along rather than freezing it until the steps stop. When a buffer has loaded, it is shown, and
 * every buffer asked for before it is dropped: it is nearer what the user is heading for than any
 * of them. At the limit a new step replaces the newest buffer, the previous target, and keeps the
 * oldest, which is furthest along and so the next picture to show. Stepping back to the picture on
 * screen drops them all; stepping to a Time already loading keeps only that one.
 *
 * The buffers' sources and layers need ids of their own while they exist, so the ids on the map
 * drift from the ids in the built style (`basemap` → `basemap~3`). A source's suffix is the one
 * thing remembered, and a raster layer takes its source's. Every style handed to `setStyle` is
 * renamed to the live ids first, which keeps MapLibre's diff as small as it was: a resampling change
 * after a Time step is still one paint property, not a reloaded source.
 */
export function createStyleApplier<T>(map: ApplierMap, options: StyleApplierOptions<T>) {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxBuffers = Math.max(1, options.maxBuffers ?? 2);
  /** The style on screen, as built. */
  let shown: StyleSpecification | undefined;
  /** Oldest request first. */
  let buffers: Buffer<T>[] = [];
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

  /**
   * True while the applier itself changes the map. MapLibre fires `sourcedata` synchronously from
   * inside `addSource` and `removeSource`, and a `check` run from there would commit in the middle
   * of another change: a commit re-entered for the same buffer threw halfway and left the ids
   * recorded here out of step with the map for good.
   */
  let busy = false;

  /** Runs a change to the map with `check` held off, then catches up on anything that loaded meanwhile. */
  function quietly(change: () => void) {
    if (busy) return change();
    busy = true;
    try {
      change();
    } finally {
      busy = false;
    }
    check();
  }

  /** Not a source that failed, which MapLibre calls loaded too: it never learns its tiles. */
  function arrived(id: string): boolean {
    return map.isSourceLoaded(id) && (map.getSource(id) as { tiles?: unknown }).tiles !== undefined;
  }

  function check() {
    if (busy) return;
    // The newest loaded buffer wins; the ones before it are dropped as it is shown.
    for (let index = buffers.length - 1; index >= 0; index--) {
      const buffer = buffers[index]!;
      if (buffer.sources.every((id) => arrived(id + buffer.suffix))) return commit(buffer);
    }
  }

  /** Keeps the one `sourcedata` listener attached exactly while something is loading. */
  function setBuffers(next: Buffer<T>[]) {
    if (buffers.length === 0 && next.length > 0) map.on("sourcedata", check);
    if (buffers.length > 0 && next.length === 0) map.off("sourcedata", check);
    const changed = buffers.length > 0 !== next.length > 0;
    buffers = next;
    if (changed) options.onPending?.(next.length > 0);
  }

  function remove(buffer: Buffer<T>) {
    buffer.clearTimer();
    for (const layer of buffer.layers) if (map.getLayer(layer.id + buffer.suffix)) map.removeLayer(layer.id + buffer.suffix);
    for (const id of buffer.sources) if (map.getSource(id + buffer.suffix)) map.removeSource(id + buffer.suffix);
  }

  // Everything below updates `buffers` before it touches the map, so that nothing MapLibre fires on
  // the way can see a buffer that is already on its way out.

  function dropAll(except?: Buffer<T>) {
    const dropped = buffers.filter((buffer) => buffer !== except);
    setBuffers(except ? [except] : []);
    for (const buffer of dropped) remove(buffer);
  }

  function show(style: StyleSpecification, token: T) {
    shown = style;
    options.onShown(token);
  }

  function commit(buffer: Buffer<T>) {
    const index = buffers.indexOf(buffer);
    if (index === -1) return;
    quietly(() => {
      const older = buffers.slice(0, index);
      setBuffers(buffers.slice(index + 1));
      buffer.clearTimer();
      // The ids on screen are worked out before the suffixes move on to the buffer's.
      const oldLayers = buffer.layers.map(liveLayer);
      const oldSources = buffer.sources.map(liveSource);
      for (const id of buffer.sources) suffixes.set(id, buffer.suffix);

      for (const stale of older) remove(stale);
      for (const layer of buffer.layers) map.setPaintProperty(layer.id + buffer.suffix, "raster-opacity", layer.paint?.["raster-opacity"]);
      for (const id of oldLayers) map.removeLayer(id);
      for (const id of oldSources) map.removeSource(id);
      show(buffer.style, buffer.token);
    });
  }

  function startSwap(next: StyleSpecification, sources: string[], token: T) {
    if (buffers.length >= maxBuffers) {
      const replaced = buffers.at(-1)!;
      setBuffers(buffers.slice(0, -1));
      remove(replaced);
    }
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

    const buffer: Buffer<T> = { style: next, token, suffix, sources, layers, clearTimer: () => clearTimeout(timer) };
    const timer = setTimeout(() => commit(buffer), timeoutMs);
    setBuffers([...buffers, buffer]);
  }

  return {
    apply(next: StyleSpecification, token: T) {
      quietly(() => applyNow(next, token));
    },

    /** Stops listening. Leaves the map as it is, since it is about to be removed. */
    dispose() {
      for (const buffer of buffers) buffer.clearTimer();
      if (buffers.length > 0) map.off("sourcedata", check);
      buffers = [];
    },
  };

  function applyNow(next: StyleSpecification, token: T) {
    // A Time already loading: keep only it, since every other buffer is now off the way to it.
    const loading = buffers.find((buffer) => planSourceSwap(buffer.style, next)?.length === 0);
    if (loading) {
      loading.token = token;
      if (buffers.length > 1) dropAll(loading);
      return;
    }

    const sources = planSourceSwap(shown, next);
    if (sources?.length === 0) {
      // Back to the picture on screen, or nothing it draws changed.
      dropAll();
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
    dropAll();
    options.onReplace?.();
    // From one vendor's map to another's, MapLibre's diff changes the font server before it removes the
    // old map, whose fonts the new server does not have: a burst of 404s for labels about to go. Labels
    // coming or going over imagery do not have two, and there the diff is what keeps the imagery loaded.
    const changesFonts = shown?.glyphs !== undefined && next.glyphs !== undefined && shown.glyphs !== next.glyphs;
    map.setStyle(toLive(next), { diff: !changesFonts });
    show(next, token);
  }
}
