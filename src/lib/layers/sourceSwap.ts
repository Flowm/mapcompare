import type { SourceSpecification, StyleSpecification } from "maplibre-gl";

/**
 * Changing a pane's Time changes nothing but where its raster source fetches tiles from. Handing
 * that to `setStyle` made every Time step flash the pane: MapLibre's style diff cannot patch a
 * raster source, so it removes the source and adds it back, dropping every tile on screen until the
 * new ones arrive. Reloading the source in place (`setTiles`) stopped the flash but tore the
 * picture instead, old and new Times side by side as tiles arrived.
 *
 * So a Time step is double-buffered (see `styleApplier.ts`), and this module decides when that is
 * safe. Pure, so the decision can be tested without a map.
 */

/**
 * What MapLibre is handed. Attribution is stripped because we render credits ourselves
 * (`attributionControl: false`) and MapLibre has no use for it, and because the credit names the
 * year for EOX and EUMETSAT: kept, it would make otherwise identical sources differ by Time.
 */
export function forMapLibre(style: StyleSpecification): StyleSpecification {
  const sources: StyleSpecification["sources"] = {};
  for (const [id, source] of Object.entries(style.sources)) sources[id] = withoutAttribution(source);
  return { ...style, sources };
}

export function withoutAttribution(source: SourceSpecification): SourceSpecification {
  if (!("attribution" in source)) return source;
  const { attribution: _, ...rest } = source;
  return rest as SourceSpecification;
}

/** A source minus where it fetches from, and minus the attribution MapLibre never sees. */
function withoutLocation(source: SourceSpecification): object {
  const rest = withoutAttribution(source);
  if (rest.type !== "raster") return rest;
  const { tiles: _t, url: _u, ...fixed } = rest;
  return fixed;
}

/** Where a raster source fetches from; empty for any other kind, whose changes `fixedPart` catches. */
const location = (source: SourceSpecification | undefined) => (source?.type === "raster" ? JSON.stringify([source.tiles, source.url]) : "");

/** Everything a swap cannot change. */
const fixedPart = (style: StyleSpecification) =>
  JSON.stringify({ ...style, sources: Object.fromEntries(Object.entries(style.sources).map(([id, source]) => [id, withoutLocation(source)])) });

/**
 * The raster sources that must move to other tiles to turn `before` into `after`, or `undefined`
 * when the two differ in anything else and a full `setStyle` is needed. An empty list means
 * nothing changed at all.
 */
export function planSourceSwap(before: StyleSpecification | undefined, after: StyleSpecification): string[] | undefined {
  if (!before || fixedPart(before) !== fixedPart(after)) return undefined;
  return Object.keys(after.sources).filter((id) => location(before.sources[id]) !== location(after.sources[id]));
}
