import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";

import { forMapLibreRenderer, mapboxStyleToken } from "./mapboxStyle";

/** The shape of Mapbox Streets v12, cut down to the parts that need converting. */
const STREETS = {
  version: 8,
  projection: { name: "globe" },
  fog: { range: [2, 20] },
  sources: { composite: { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8,mapbox.mapbox-terrain-v2" } },
  sprite: "mapbox://sprites/mapbox/streets-v12",
  glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf",
  layers: [{ id: "land", type: "background" }],
} as unknown as StyleSpecification;

describe("mapboxStyleToken", () => {
  it("reads the token of a Mapbox style request", () => {
    expect(mapboxStyleToken("https://api.mapbox.com/styles/v1/mapbox/streets-v12?access_token=pk.abc")).toBe("pk.abc");
  });

  it("answers for no other host", () => {
    expect(mapboxStyleToken("https://tiles.openfreemap.org/styles/liberty")).toBeUndefined();
    expect(mapboxStyleToken("https://api.mapbox.com.evil.test/styles/v1/x?access_token=pk.abc")).toBeUndefined();
  });
});

describe("forMapLibreRenderer", () => {
  const style = forMapLibreRenderer(STREETS, "pk.abc");

  it("points tiles, fonts and icons at Mapbox's https API, each with the token", () => {
    expect(style.sources.composite).toStrictEqual({
      type: "vector",
      url: "https://api.mapbox.com/v4/mapbox.mapbox-streets-v8,mapbox.mapbox-terrain-v2.json?access_token=pk.abc&secure",
    });
    // The placeholders must survive, unescaped, for MapLibre to fill.
    expect(style.glyphs).toBe("https://api.mapbox.com/fonts/v1/mapbox/{fontstack}/{range}.pbf?access_token=pk.abc");
    expect(style.sprite).toBe("https://api.mapbox.com/styles/v1/mapbox/streets-v12/sprite?access_token=pk.abc");
    expect(JSON.stringify(style)).not.toContain("mapbox://");
  });

  it("drops the projection and fog, whose Mapbox spelling MapLibre rejects", () => {
    expect(style).not.toHaveProperty("projection");
    expect(style).not.toHaveProperty("fog");
  });

  it("leaves layers and ordinary https sources alone, and its input unchanged", () => {
    const before = structuredClone(STREETS);
    const plain = { type: "vector", url: "https://tiles.test/planet" } as const;
    const out = forMapLibreRenderer({ ...STREETS, sources: { plain } }, "pk.abc");
    expect(out.sources.plain).toStrictEqual(plain);
    expect(out.layers).toStrictEqual(STREETS.layers);
    expect(STREETS).toStrictEqual(before);
  });
});
