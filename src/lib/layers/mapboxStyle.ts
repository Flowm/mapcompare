import type { SourceSpecification, SpriteSpecification, StyleSpecification } from "maplibre-gl";

/**
 * Makes a Mapbox style.json something MapLibre can load.
 *
 * Mapbox's documents name their tiles, fonts and icons as `mapbox://` addresses, which only Mapbox's
 * own renderer understands: MapLibre dropped them when it forked. Each has a plain https equivalent
 * in Mapbox's public API, and that is all this swaps in.
 *
 * Only for the classic styles. Mapbox Standard draws nothing without `imports`, which MapLibre has no
 * equivalent of.
 */

const API = "https://api.mapbox.com";
const SCHEME = "mapbox://";

/** The access token of a request for a Mapbox style document, or `undefined` for any other URL. */
export function mapboxStyleToken(url: string): string | undefined {
  if (!url.startsWith(`${API}/styles/`)) return undefined;
  return new URL(url).searchParams.get("access_token") ?? undefined;
}

/** Returns a new document: https addresses for every `mapbox://` one, and no projection or fog. */
export function forMapLibreRenderer(style: StyleSpecification, token: string): StyleSpecification {
  // `projection` is written `{ name }` rather than `{ type }`, which fails MapLibre's validation and
  // with it the whole style. The app sets its own. `fog` is a Mapbox-only property.
  const { projection: _projection, fog: _fog, ...rest } = style as StyleSpecification & { fog?: unknown };
  const converted: StyleSpecification = {
    ...rest,
    sources: Object.fromEntries(Object.entries(style.sources).map(([id, source]) => [id, httpsSource(source, token)])),
  };
  if (style.glyphs) converted.glyphs = httpsGlyphs(style.glyphs, token);
  if (style.sprite) converted.sprite = httpsSprite(style.sprite, token);
  return converted;
}

const withToken = (url: string, token: string) => `${url}?access_token=${encodeURIComponent(token)}`;

/** `mapbox://a,b` is a TileJSON of those tilesets combined. */
function httpsSource(source: SourceSpecification, token: string): SourceSpecification {
  if (!("url" in source) || typeof source.url !== "string" || !source.url.startsWith(SCHEME)) return source;
  // `secure` asks for https tile addresses.
  return { ...source, url: `${withToken(`${API}/v4/${source.url.slice(SCHEME.length)}.json`, token)}&secure` } as SourceSpecification;
}

/** The `{fontstack}` and `{range}` placeholders pass through untouched, for MapLibre to fill. */
function httpsGlyphs(glyphs: string, token: string): string {
  const prefix = `${SCHEME}fonts/`;
  return glyphs.startsWith(prefix) ? withToken(`${API}/fonts/v1/${glyphs.slice(prefix.length)}`, token) : glyphs;
}

/** MapLibre adds `@2x.png` and `.json` to the path, ahead of the query, so the token may follow it here. */
function httpsSprite(sprite: SpriteSpecification, token: string): SpriteSpecification {
  if (typeof sprite !== "string") return sprite.map((s) => ({ ...s, url: httpsSpriteUrl(s.url, token) }));
  return httpsSpriteUrl(sprite, token);
}

function httpsSpriteUrl(url: string, token: string): string {
  const prefix = `${SCHEME}sprites/`;
  return url.startsWith(prefix) ? withToken(`${API}/styles/v1/${url.slice(prefix.length)}/sprite`, token) : url;
}
