import type { StyleSpecification } from "maplibre-gl";

/**
 * How every pane lays the Earth out: the flat Web Mercator plane, or a 3D globe.
 *
 * Global rather than per-pane, like the label overlay: two panes in different projections would
 * show the same imagery bent two ways, and the difference the user sees would no longer be about the
 * imagery. MapLibre blends the globe back into Mercator as it zooms in, so close up the globe changes
 * nothing; it is the zoomed-out view, where Mercator inflates the poles, that it is for.
 *
 * A list rather than a boolean so another projection is one more entry here, and one more value of
 * the URL's `proj`, rather than a second flag.
 */
export const PROJECTIONS = ["mercator", "globe"] as const;

export type Projection = (typeof PROJECTIONS)[number];

/** What a link that names no projection shows. Never written to the URL. */
export const DEFAULT_PROJECTION: Projection = "mercator";

export function isProjection(value: string): value is Projection {
  return (PROJECTIONS as readonly string[]).includes(value);
}

/**
 * Puts `style` in `projection`. The globe also gets an atmosphere around its rim that fades out as
 * the globe fills the screen.
 *
 * Returns a new document rather than mutating: the input may be a cached fetched style shared with
 * other panes. A style that brings its own sky keeps it, but never its own projection: VersaTiles'
 * maps declare a globe, and one drawn beside a flat pane would differ in shape rather than content.
 */
export function applyProjection(style: StyleSpecification, projection: Projection): StyleSpecification {
  if (projection === "mercator") return style.projection ? { ...style, projection: { type: "mercator" } } : style;
  return {
    ...style,
    projection: { type: "globe" },
    sky: style.sky ?? { "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0] },
  };
}
