import type { LayerSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyProjection } from "../projection";
import { BASEMAP_LAYER_ID, BASEMAP_SOURCE_ID, buildRasterStyle } from "./buildStyle";
import { getLayer } from "./registry";
import { type ApplierMap, createStyleApplier } from "./styleApplier";
import type { ResolvedTime } from "./time";
import type { XyzLayer } from "./types";

const eox = getLayer("eox.s2cloudless") as XyzLayer;
const esri = getLayer("esri.imagery") as XyzLayer;
const at = (time: string): ResolvedTime => ({ time, value: time, year: time.slice(0, 4) });
const eoxAt = (year: string) => buildRasterStyle(eox, at(year), undefined);

/** Enough of a map to watch what the applier does: the live sources and layers, in draw order. */
class FakeMap implements ApplierMap {
  sources = new Map<string, SourceSpecification>();
  layers: LayerSpecification[] = [];
  loaded = new Set<string>();
  setStyles: StyleSpecification[] = [];
  diffed: boolean[] = [];
  private listeners = new Set<() => void>();

  setStyle(style: StyleSpecification, options: { diff: boolean }) {
    this.setStyles.push(style);
    this.diffed.push(options.diff);
    this.sources = new Map(Object.entries(style.sources));
    this.layers = [...style.layers];
  }
  getSource(id: string) {
    return this.sources.get(id);
  }
  getLayer(id: string) {
    return this.layers.find((l) => l.id === id);
  }
  // Like MapLibre, adding and removing a source fires `sourcedata` before the call returns.
  addSource(id: string, source: SourceSpecification) {
    this.sources.set(id, source);
    this.emit();
  }
  removeSource(id: string) {
    if (!this.sources.delete(id)) throw new Error(`There is no source with this ID=${id}`);
    this.emit();
  }
  addLayer(layer: LayerSpecification, beforeId?: string) {
    const index = beforeId ? this.layers.findIndex((l) => l.id === beforeId) : -1;
    if (index === -1) this.layers.push(layer);
    else this.layers.splice(index, 0, layer);
  }
  removeLayer(id: string) {
    if (!this.getLayer(id)) throw new Error(`Cannot remove non-existing layer "${id}".`);
    this.layers = this.layers.filter((l) => l.id !== id);
  }
  setPaintProperty(id: string, name: string, value: unknown) {
    const layer = this.getLayer(id) as { paint?: Record<string, unknown> };
    layer.paint = { ...layer.paint, [name]: value };
  }
  isSourceLoaded(id: string) {
    if (!this.sources.has(id)) throw new Error(`There is no tile manager with ID '${id}'`);
    return this.loaded.has(id);
  }
  on(_: "sourcedata", listener: () => void) {
    this.listeners.add(listener);
  }
  off(_: "sourcedata", listener: () => void) {
    this.listeners.delete(listener);
  }
  /** Marks a source's tiles as all arrived and tells whoever listens. */
  finish(id: string) {
    this.loaded.add(id);
    this.emit();
  }
  private emit() {
    for (const listener of this.listeners) listener();
  }
  get listening() {
    return this.listeners.size;
  }
}

describe("createStyleApplier", () => {
  let map: FakeMap;
  let shown: string[];
  let pending: boolean[];
  let applier: ReturnType<typeof createStyleApplier<string>>;

  beforeEach(() => {
    vi.useFakeTimers();
    map = new FakeMap();
    shown = [];
    pending = [];
    applier = createStyleApplier<string>(map, { onShown: (t) => shown.push(t), onPending: (p) => pending.push(p), timeoutMs: 1000 });
  });
  afterEach(() => vi.useRealTimers());

  it("rebuilds rather than diffs when one map's fonts give way to another's", () => {
    const imagery = eoxAt("2024");
    const withFonts = (host: string): StyleSpecification => ({ ...imagery, glyphs: `https://${host}/{fontstack}/{range}.pbf` });
    applier.apply(imagery, "imagery");
    applier.apply(withFonts("a.test"), "labelled");
    applier.apply(withFonts("b.test"), "another vendor");
    applier.apply(imagery, "imagery again");
    expect(map.diffed).toStrictEqual([true, true, false, true]);
  });

  it("sets the first style outright, without attribution", () => {
    applier.apply(eoxAt("2019"), "2019");
    expect(map.setStyles).toHaveLength(1);
    expect(map.sources.get(BASEMAP_SOURCE_ID)).not.toHaveProperty("attribution");
    expect(shown).toStrictEqual(["2019"]);
  });

  it("keeps the old Time on screen until every tile of the new one has arrived", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");

    // Loading beneath the shown layer, invisible; nothing restyled.
    expect(map.setStyles).toHaveLength(1);
    expect(map.layers.map((l) => l.id)).toStrictEqual([`${BASEMAP_LAYER_ID}~1`, BASEMAP_LAYER_ID]);
    expect((map.layers[0] as { paint: Record<string, unknown> }).paint["raster-opacity"]).toBe(0);
    // Without this the commit fades the new Time in from black over MapLibre's default 300 ms.
    expect((map.layers[0] as { paint: Record<string, unknown> }).paint["raster-opacity-transition"]).toStrictEqual({ duration: 0, delay: 0 });
    expect(shown).toStrictEqual(["2019"]);
    expect(pending).toStrictEqual([true]);

    map.finish(`${BASEMAP_SOURCE_ID}~1`);
    expect(map.layers.map((l) => l.id)).toStrictEqual([`${BASEMAP_LAYER_ID}~1`]);
    expect((map.layers[0] as { paint: Record<string, unknown> }).paint["raster-opacity"]).toBeUndefined();
    expect([...map.sources.keys()]).toStrictEqual([`${BASEMAP_SOURCE_ID}~1`]);
    expect(shown).toStrictEqual(["2019", "2020"]);
    expect(pending).toStrictEqual([true, false]);
    expect(map.listening).toBe(0);
  });

  const ids = () => map.layers.map((l) => l.id);
  const B = BASEMAP_LAYER_ID;
  const S = BASEMAP_SOURCE_ID;

  it("keeps the oldest Time loading at the limit and replaces the previous target", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2021"), "2021");
    expect(ids()).toStrictEqual([`${B}~1`, `${B}~2`, B]);
    applier.apply(eoxAt("2022"), "2022");
    // 2021 was the target and is replaced; 2020 is furthest along and stays.
    expect(ids()).toStrictEqual([`${B}~1`, `${B}~3`, B]);
    expect(map.sources.has(`${S}~2`)).toBe(false);
  });

  it("shows a Time on the way as soon as it has loaded, and keeps loading the target", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2021"), "2021");
    map.finish(`${S}~1`);
    expect(shown).toStrictEqual(["2019", "2020"]);
    expect(ids()).toStrictEqual([`${B}~1`, `${B}~2`]);
    expect(pending).toStrictEqual([true]);

    map.finish(`${S}~2`);
    expect(shown).toStrictEqual(["2019", "2020", "2021"]);
    expect(ids()).toStrictEqual([`${B}~2`]);
    expect(pending).toStrictEqual([true, false]);
    expect(map.listening).toBe(0);
  });

  it("survives MapLibre firing sourcedata from inside its own calls, and stays in step after", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2021"), "2021");
    // Both loaded: the commit's own removeSource fires sourcedata while it is still swapping.
    map.loaded.add(`${S}~1`);
    map.finish(`${S}~2`);
    expect(shown).toStrictEqual(["2019", "2021"]);
    expect(ids()).toStrictEqual([`${B}~2`]);

    applier.apply(eoxAt("2022"), "2022");
    map.finish(`${S}~3`);
    expect(ids()).toStrictEqual([`${B}~3`]);
    expect(shown.at(-1)).toBe("2022");
    expect(map.setStyles).toHaveLength(1);
  });

  it("drops the Times asked for before one that loads first", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2021"), "2021");
    map.finish(`${S}~2`);
    expect(shown).toStrictEqual(["2019", "2021"]);
    expect(ids()).toStrictEqual([`${B}~2`]);
    expect([...map.sources.keys()]).toStrictEqual([`${S}~2`]);
  });

  it("keeps only the Time stepped back to when it is already loading", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2021"), "2021");
    applier.apply(eoxAt("2020"), "2020 again");
    expect(ids()).toStrictEqual([`${B}~1`, B]);
    map.finish(`${S}~1`);
    expect(shown).toStrictEqual(["2019", "2020 again"]);
  });

  it("with one buffer, abandons the Time loading on every step", () => {
    const single = new FakeMap();
    const seen: string[] = [];
    const one = createStyleApplier<string>(single, { onShown: (t) => seen.push(t), maxBuffers: 1 });
    one.apply(eoxAt("2019"), "2019");
    one.apply(eoxAt("2020"), "2020");
    one.apply(eoxAt("2021"), "2021");
    expect(single.layers.map((l) => l.id)).toStrictEqual([`${B}~2`, B]);
    single.finish(`${S}~2`);
    expect(seen).toStrictEqual(["2019", "2021"]);
  });

  it("drops the Time loading when stepping back to the one on screen, with no new buffer", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2019"), "2019 again");
    expect(map.layers.map((l) => l.id)).toStrictEqual([BASEMAP_LAYER_ID]);
    expect([...map.sources.keys()]).toStrictEqual([BASEMAP_SOURCE_ID]);
    expect(shown).toStrictEqual(["2019", "2019 again"]);
    expect(pending).toStrictEqual([true, false]);
    expect(map.setStyles).toHaveLength(1);
  });

  it("swaps anyway once the timeout passes, rather than leaving the pane stale", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    vi.advanceTimersByTime(1000);
    expect(shown).toStrictEqual(["2019", "2020"]);
    expect(map.layers.map((l) => l.id)).toStrictEqual([`${BASEMAP_LAYER_ID}~1`]);
  });

  it("keeps the picture on screen while a Time whose source failed is replaced", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    // A source whose TileJSON failed counts as loaded, without any tiles to draw.
    map.sources.set(`${S}~1`, { type: "raster", url: "stac://image/https://s.test/gone.json" });
    map.finish(`${S}~1`);
    expect(shown).toStrictEqual(["2019"]);
    applier.apply(eoxAt("2021"), "2021");
    map.finish(`${S}~2`);
    expect(shown).toStrictEqual(["2019", "2021"]);
    expect(ids()).toStrictEqual([`${B}~2`]);
  });

  it("swaps again from the live ids after a swap", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    map.finish(`${BASEMAP_SOURCE_ID}~1`);
    applier.apply(eoxAt("2021"), "2021");
    map.finish(`${BASEMAP_SOURCE_ID}~2`);
    expect(map.layers.map((l) => l.id)).toStrictEqual([`${BASEMAP_LAYER_ID}~2`]);
    expect(shown.at(-1)).toBe("2021");
  });

  it("restyles under the live ids, so a later setting change stays a small diff", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    map.finish(`${BASEMAP_SOURCE_ID}~1`);
    applier.apply(applyProjection(eoxAt("2020"), "globe"), "globe");
    const last = map.setStyles.at(-1)!;
    expect(Object.keys(last.sources)).toStrictEqual([`${BASEMAP_SOURCE_ID}~1`]);
    expect(last.layers[0]).toMatchObject({ id: `${BASEMAP_LAYER_ID}~1`, source: `${BASEMAP_SOURCE_ID}~1` });
  });

  it("says when the picture starts being replaced, for whatever describes the old one", () => {
    const onReplace = vi.fn();
    const own = createStyleApplier<string>(new FakeMap(), { onShown: () => {}, onReplace });
    own.apply(eoxAt("2019"), "2019");
    own.apply(eoxAt("2020"), "2020");
    own.apply(eoxAt("2020"), "2020");
    expect(onReplace).toHaveBeenCalledTimes(2);
  });

  it("restyles outright for a different Layer, dropping a Time still loading", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(buildRasterStyle(esri, undefined, undefined), "esri");
    expect(map.setStyles).toHaveLength(2);
    expect(shown).toStrictEqual(["2019", "esri"]);
    expect(pending).toStrictEqual([true, false]);
    expect(map.listening).toBe(0);
  });

  it("re-applying the style still loading keeps waiting for it", () => {
    applier.apply(eoxAt("2019"), "2019");
    applier.apply(eoxAt("2020"), "2020");
    applier.apply(eoxAt("2020"), "2020 again");
    expect(shown).toStrictEqual(["2019"]);
    map.finish(`${BASEMAP_SOURCE_ID}~1`);
    expect(shown).toStrictEqual(["2019", "2020 again"]);
  });
});
