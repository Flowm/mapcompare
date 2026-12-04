import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";

import { applyProjection } from "../projection";
import { BASEMAP_SOURCE_ID, buildRasterStyle } from "./buildStyle";
import { getLayer } from "./registry";
import { forMapLibre, planSourceSwap } from "./sourceSwap";
import type { ResolvedTime } from "./time";
import type { StacLayer, XyzLayer } from "./types";

const eox = getLayer("eox.s2cloudless") as XyzLayer;
const esri = getLayer("esri.imagery") as XyzLayer;
const mosaic = getLayer("satvis.georing") as StacLayer;

const at = (time: string, value = time): ResolvedTime => ({ time, value, year: time.slice(0, 4) });

describe("planSourceSwap", () => {
  it("swaps only the raster source when only the Time changed", () => {
    const before = buildRasterStyle(eox, at("2019"), undefined);
    const after = buildRasterStyle(eox, at("2020"), undefined);
    expect(planSourceSwap(before, after)).toStrictEqual([BASEMAP_SOURCE_ID]);
  });

  it("ignores the attribution, which names the year and is never handed to MapLibre", () => {
    const before = forMapLibre(buildRasterStyle(eox, at("2019"), undefined));
    const after = buildRasterStyle(eox, at("2020"), undefined);
    expect(planSourceSwap(before, after)).toHaveLength(1);
  });

  it("swaps a COG's source when a STAC Time changes", () => {
    const before = buildRasterStyle(mosaic, at("a", "https://x/a.tif"), undefined);
    const after = buildRasterStyle(mosaic, at("b", "https://x/b.tif"), undefined);
    expect(planSourceSwap(before, after)).toStrictEqual([BASEMAP_SOURCE_ID]);
  });

  it("has nothing to do when the style is unchanged", () => {
    const style = buildRasterStyle(eox, at("2019"), undefined);
    expect(planSourceSwap(style, style)).toStrictEqual([]);
    expect(planSourceSwap(style, buildRasterStyle(eox, at("2019"), undefined))).toStrictEqual([]);
  });

  it("needs a full setStyle for a different Layer, a paint change or a projection change", () => {
    const before = buildRasterStyle(eox, at("2019"), undefined);
    expect(planSourceSwap(before, buildRasterStyle(esri, undefined, undefined))).toBeUndefined();
    expect(planSourceSwap(before, buildRasterStyle(eox, at("2020"), undefined, { resampling: "nearest" }))).toBeUndefined();
    expect(planSourceSwap(before, applyProjection(buildRasterStyle(eox, at("2020"), undefined), "globe"))).toBeUndefined();
  });

  it("needs a full setStyle when nothing is applied yet or a source is added", () => {
    const after = buildRasterStyle(eox, at("2019"), undefined);
    expect(planSourceSwap(undefined, after)).toBeUndefined();
    const withExtra: StyleSpecification = { ...after, sources: { ...after.sources, labels: { type: "vector", url: "https://x" } } };
    expect(planSourceSwap(after, withExtra)).toBeUndefined();
  });
});

describe("forMapLibre", () => {
  it("strips attribution without touching the input", () => {
    const style = buildRasterStyle(eox, at("2019"), undefined);
    const stripped = forMapLibre(style);
    expect(stripped.sources[BASEMAP_SOURCE_ID]).not.toHaveProperty("attribution");
    expect(style.sources[BASEMAP_SOURCE_ID]).toHaveProperty("attribution");
  });
});
