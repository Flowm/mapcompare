import type { StyleSpecification } from "maplibre-gl";

import { forMapLibreRenderer, mapboxStyleToken } from "@/lib/layers/mapboxStyle";
import { labelOverlayStyleUrl } from "@/lib/layers/registry";

/**
 * Fetching and caching third-party style.json documents.
 *
 * Style-URL providers are fetched rather than handed straight to `map.setStyle(url)` so we
 * own the resulting object. That is what makes the label overlay possible: `glyphs` and
 * `sprite` are style-level properties and cannot be changed after a style has loaded, so the
 * overlay's font and sprite endpoints have to be merged in before the style is applied.
 *
 * Owning it is also what lets a Mapbox document be loaded at all: see `mapboxStyle.ts`.
 *
 * The cache is keyed on the resolved URL, so panes showing the same provider share one
 * request, and the standalone OpenFreeMap Liberty map shares its fetch with the label
 * overlay that is extracted from the same document.
 */

const cache = new Map<string, Promise<StyleSpecification>>();

export function fetchStyle(url: string): Promise<StyleSpecification> {
  const cached = cache.get(url);
  if (cached) return cached;

  const pending = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Style fetch failed: ${res.status} ${res.statusText}`);
    const style = (await res.json()) as StyleSpecification;
    const token = mapboxStyleToken(url);
    return token === undefined ? style : forMapLibreRenderer(style, token);
  })();

  // A rejected promise must not poison the cache, or one flaky request permanently breaks
  // the provider for the rest of the session.
  pending.catch(() => cache.delete(url));

  cache.set(url, pending);
  return pending;
}

/** Test seam and a way to force a refetch. */
export function clearStyleCache(): void {
  cache.clear();
}

/**
 * The style the label overlay is extracted from.
 *
 * Read from the registry entry rather than written out again here. It is BY DEFINITION the same URL
 * as the standalone OpenFreeMap Liberty map, which is what lets both share one cached fetch: turning
 * labels on beside a Liberty pane costs nothing extra.
 */
export function fetchLabelOverlayStyle(): Promise<StyleSpecification> {
  return fetchStyle(labelOverlayStyleUrl());
}
