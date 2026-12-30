import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";

import { applyProjection, isProjection } from "./projection";

const BASE: StyleSpecification = {
  version: 8,
  sources: { basemap: { type: "raster", tiles: ["https://tiles.test/{z}/{x}/{y}.png"], attribution: "Base" } },
  layers: [{ id: "basemap", type: "raster", source: "basemap" }],
};

describe("applyProjection", () => {
  it("returns a Mercator style untouched", () => {
    expect(applyProjection(BASE, "mercator")).toBe(BASE);
  });

  it("flattens a style that declares a globe of its own, as VersaTiles' maps do", () => {
    const globe: StyleSpecification = { ...BASE, projection: { type: "globe" } };
    expect(applyProjection(globe, "mercator").projection).toEqual({ type: "mercator" });
    expect(globe.projection).toEqual({ type: "globe" });
  });

  it("switches the projection to the globe", () => {
    expect(applyProjection(BASE, "globe").projection).toEqual({ type: "globe" });
  });

  it("keeps the base style's sources and layers", () => {
    const style = applyProjection(BASE, "globe");
    expect(style.sources).toBe(BASE.sources);
    expect(style.layers).toBe(BASE.layers);
  });

  it("does not mutate its input, which may be a cached style shared by panes", () => {
    const before = structuredClone(BASE);
    applyProjection(BASE, "globe");
    expect(BASE).toEqual(before);
  });

  it("keeps a sky the style brings with it", () => {
    const sky = { "sky-color": "#000000" };
    expect(applyProjection({ ...BASE, sky }, "globe").sky).toBe(sky);
  });
});

describe("isProjection", () => {
  it("accepts only the projections the app knows", () => {
    expect(isProjection("globe")).toBe(true);
    expect(isProjection("mercator")).toBe(true);
    expect(isProjection("Globe")).toBe(false);
    expect(isProjection("albers")).toBe(false);
  });
});
