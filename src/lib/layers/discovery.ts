import type { Layer, StacLayer, TimeValue, WmsLayer, WmtsLayer } from "./types";

/**
 * Reading a service's own account of which Times it has.
 *
 * Parsers over documents fetched by whoever calls them — the app (`api/discovery.ts`) and
 * `scripts/probe-tiles.mjs` alike, which is why nothing here imports anything at runtime: Node runs
 * this file directly with its types stripped. Plain string scanning rather than DOMParser: GIBS'
 * capabilities are 5.8 MB describing 1,330 layers of which we want one, and this has to run in
 * Node, where there is no DOM.
 */

/** Most items read to learn a STAC collection's Times, when its links do not say. Past this it needs a STAC API. */
export const STAC_ITEM_LIMIT = 500;

export type DiscoverableLayer = WmtsLayer | WmsLayer | StacLayer;

export function canDiscover(layer: Layer): layer is DiscoverableLayer {
  return layer.kind === "wmts" || layer.kind === "wms" || layer.kind === "stac";
}

export function wmsCapabilitiesUrl(url: string): string {
  return `${url}?service=WMS&version=1.3.0&request=GetCapabilities`;
}

/**
 * A GetMap request per tile, at the tile's own Web Mercator bbox. MapLibre fills
 * `{bbox-epsg-3857}` itself, so a WMS needs no tiling service in front of it.
 */
export function wmsTemplate(layer: WmsLayer): string {
  const params = [
    "service=WMS",
    "version=1.3.0",
    "request=GetMap",
    `layers=${layer.layers}`,
    "styles=",
    "crs=EPSG:3857",
    "bbox={bbox-epsg-3857}",
    `width=${layer.tileSize}`,
    `height=${layer.tileSize}`,
    "format=image/png",
    "transparent=true",
    ...(layer.time ? ["time={TIME}"] : []),
  ];
  return `${layer.url}?${params.join("&")}`;
}

function between(doc: string, from: number, open: string, close: string): string | undefined {
  const start = doc.indexOf(open, from);
  if (start === -1) return undefined;
  const end = doc.indexOf(close, start + open.length);
  return end === -1 ? undefined : doc.slice(start + open.length, end);
}

/** The `<Layer>` block that declares `identifier`, in a WMTS capabilities document. */
function wmtsLayerBlock(xml: string, identifier: string): string | undefined {
  const at = xml.indexOf(`<ows:Identifier>${identifier}</ows:Identifier>`);
  if (at === -1) return undefined;
  const start = xml.lastIndexOf("<Layer>", at);
  const end = xml.indexOf("</Layer>", at);
  return start === -1 || end === -1 ? undefined : xml.slice(start, end);
}

/**
 * The Time dimension's values for one WMTS layer: `start/end/period` runs and single dates.
 * Undefined when the document does not describe the layer or gives it no Time dimension.
 */
export function wmtsTimeValues(xml: string, identifier: string): string[] | undefined {
  const block = wmtsLayerBlock(xml, identifier);
  if (!block) return undefined;
  for (let from = 0; ;) {
    const dimStart = block.indexOf("<Dimension>", from);
    if (dimStart === -1) return undefined;
    const dimEnd = block.indexOf("</Dimension>", dimStart);
    const dim = block.slice(dimStart, dimEnd === -1 ? undefined : dimEnd);
    const id = between(dim, 0, "<ows:Identifier>", "</ows:Identifier>");
    if (id?.toLowerCase() === "time") return [...dim.matchAll(/<Value>([^<]*)<\/Value>/g)].map((m) => m[1]!.trim());
    from = dimStart + 1;
  }
}

/** Days asked for past a rolling archive's declared length, since services clean up late. */
const RETENTION_MARGIN_DAYS = 10;

/**
 * Where to ask for one layer's Times. A rolling archive is asked only for the days it still keeps:
 * GIBS describes GOES back to 2021 in 1 MB, though every tile older than about 100 days is a 404.
 */
export function wmtsDomainsUrl(domains: string, retentionDays: number | undefined, now: Date): string {
  const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  return domains.replace("{RANGE}", retentionDays === undefined ? "all" : `${day(-retentionDays - RETENTION_MARGIN_DAYS)}--${day(1)}`);
}

/** One Time, or first/last/step with a step `time.ts` reads: not zero, nor in months. */
const READABLE_INTERVAL = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?(\/\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?\/P(?=.*[1-9])(\d+D)?(T(\d+H)?(\d+M)?(\d+S)?)?)?$/;

/** The time dimension of a WMTS DescribeDomains document, or undefined when it has none or it is empty. */
export function wmtsDomainValues(xml: string): string[] | undefined {
  const at = xml.indexOf("<ows:Identifier>time</ows:Identifier>");
  const values = at === -1 ? undefined : between(xml, at, "<Domain>", "</Domain>");
  // Only what reads as Times: an answer without any says nothing, and the capabilities may.
  const readable = values?.split(",").flatMap((v) => (READABLE_INTERVAL.test(v.trim()) ? [v.trim()] : [])) ?? [];
  return readable.length > 0 ? readable : undefined;
}

/**
 * The time dimension of a WMS layer. `name` may carry a workspace prefix (`mtg_fd:rgb_geocolour`);
 * GeoServer's per-layer capabilities name it without one.
 */
export function wmsTimeValues(xml: string, name: string): string[] | undefined {
  const bare = name.includes(":") ? name.slice(name.indexOf(":") + 1) : name;
  let at = xml.indexOf(`<Name>${name}</Name>`);
  if (at === -1) at = xml.indexOf(`<Name>${bare}</Name>`);
  if (at === -1) return undefined;
  // Only this layer's own elements: they end where a child layer starts or this one closes. A
  // layer without a time dimension must not borrow the next layer's.
  const ends = [xml.indexOf("<Layer", at), xml.indexOf("</Layer>", at)].filter((i) => i !== -1);
  const own = xml.slice(at, ends.length > 0 ? Math.min(...ends) : undefined);
  const match = /<Dimension\b[^>]*\bname="time"[^>]*>([^<]*)<\/Dimension>/i.exec(own);
  return match
    ? match[1]!
        .split(",")
        .map((v) => v.trim())
        .filter((v) => v !== "")
    : undefined;
}

interface StacLink {
  rel?: string;
  href?: string;
  datetime?: unknown;
}

export interface StacItemLink {
  url: string;
  /** STAC 1.1 lets a link carry its item's datetime, which saves fetching the item. */
  datetime?: string;
}

/** The item documents a static STAC collection links to, absolute and without duplicates. */
export function stacItemLinks(collection: unknown, collectionUrl: string): StacItemLink[] {
  const links = (collection as { links?: StacLink[] } | null)?.links ?? [];
  const items = new Map<string, StacItemLink>();
  for (const l of links) {
    if (l.rel !== "item" || typeof l.href !== "string") continue;
    const url = new URL(l.href, collectionUrl).href;
    if (typeof l.datetime === "string") items.set(url, { url, datetime: l.datetime });
    else if (!items.has(url)) items.set(url, { url });
  }
  return [...items.values()];
}

export interface StacItemTime {
  datetime: string;
  href: string;
}

/** One item's moment and the absolute URL of the asset to draw, or undefined if it has neither. */
export function stacItemTime(item: unknown, itemUrl: string, asset: string): StacItemTime | undefined {
  const doc = item as { properties?: { datetime?: unknown }; assets?: Record<string, { href?: unknown }> } | null;
  const datetime = doc?.properties?.datetime;
  const href = doc?.assets?.[asset]?.href;
  if (typeof datetime !== "string" || typeof href !== "string") return undefined;
  return { datetime, href: new URL(href, itemUrl).href };
}

/** The URL scheme `maplibreProtocols.ts` registers for a STAC item whose COG is not known yet. */
export const STAC_PROTOCOL = "stac";

/** Names one asset of an item that has not been read: what a Time stands for until it is drawn. */
export function stacAssetRef(itemUrl: string, asset: string): string {
  return `${STAC_PROTOCOL}://${encodeURIComponent(asset)}/${itemUrl}`;
}

export function isStacAssetRef(value: string): boolean {
  return value.startsWith(`${STAC_PROTOCOL}://`);
}

/**
 * Reads the item a reference names and gives its asset's absolute URL. An item that cannot be read as
 * one, or lacks the asset, fails with the status of an item that is not there: it has no picture either.
 */
export async function readStacAsset(ref: string, fetchText: (url: string) => Promise<string>): Promise<string> {
  const rest = ref.slice(`${STAC_PROTOCOL}://`.length);
  const slash = rest.indexOf("/");
  const asset = decodeURIComponent(rest.slice(0, slash));
  const itemUrl = rest.slice(slash + 1);
  const text = await fetchText(itemUrl);
  let item: StacItemTime | undefined;
  try {
    item = stacItemTime(JSON.parse(text), itemUrl, asset);
  } catch {
    // Not JSON, or a link that is no URL.
  }
  if (!item) throw Object.assign(new Error(`${itemUrl} has no asset "${asset}"`), { status: 404 });
  return item.href;
}

/** The forms of a datetime `time.ts` reads. */
const READABLE_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;

/** How much of a datetime tells one Time from the next. */
const TIME_LENGTH = { year: 4, day: 10, minute: 16 };

/**
 * The links whose datetime can stand for their item, which is then read only once it is drawn.
 * Reading every item first cost the satvis mosaic 500 requests before its first tile.
 *
 * Not where two share a Time, since only reading them tells which has a picture. And none at all
 * where the newest item, the one most likely drawn next, gives another moment than its link does.
 */
async function trustedLinks(links: readonly StacItemLink[], layer: StacLayer, fetchText: (url: string) => Promise<string>): Promise<ReadonlySet<StacItemLink>> {
  const dated = links.filter((l) => READABLE_DATETIME.test(l.datetime ?? ""));
  const newest = dated.at(-1);
  if (!newest) return new Set();
  const own = await fetchText(newest.url)
    .then((doc) => (JSON.parse(doc) as { properties?: { datetime?: string } }).properties?.datetime)
    .catch(() => undefined);
  if (Math.abs(Date.parse(own ?? "") - Date.parse(newest.datetime!)) >= 60_000) return new Set();

  const timeOf = (l: StacItemLink) => l.datetime!.slice(0, TIME_LENGTH[layer.time.precision]);
  const sharing = new Map<string, number>();
  for (const l of dated) sharing.set(timeOf(l), (sharing.get(timeOf(l)) ?? 0) + 1);
  return new Set(dated.filter((l) => sharing.get(timeOf(l)) === 1));
}

/** What a service says about its Times, before it becomes a domain. */
export type DiscoveredTimes = { intervals: string[] } | { values: TimeValue[] };

/**
 * Asks a Layer's service which Times it has, through whatever `fetchText` the caller supplies.
 * Undefined when the service does not describe the Layer at all.
 */
export async function discoverTimes(layer: DiscoverableLayer, fetchText: (url: string) => Promise<string>, now: Date): Promise<DiscoveredTimes | undefined> {
  if (layer.kind === "wmts") {
    if (layer.domains) {
      const own = await fetchText(wmtsDomainsUrl(layer.domains, layer.time.series?.retentionDays, now)).then(wmtsDomainValues, () => undefined);
      if (own) return { intervals: own };
    }
    const intervals = wmtsTimeValues(await fetchText(layer.capabilities), layer.layer);
    return intervals ? { intervals } : undefined;
  }
  if (layer.kind === "wms") {
    const intervals = wmsTimeValues(await fetchText(layer.capabilities ?? wmsCapabilitiesUrl(layer.url)), layer.layers);
    return intervals ? { intervals } : undefined;
  }
  const links = stacItemLinks(JSON.parse(await fetchText(layer.collection)), layer.collection);
  const trusted = await trustedLinks(links, layer, fetchText);
  const urls = links.flatMap((l) => (trusted.has(l) ? [] : [l.url])).slice(-STAC_ITEM_LIMIT);
  // An item listed but already deleted is a normal state for a rolling archive, not a failure.
  const items = await Promise.all(
    urls.map((url) =>
      fetchText(url)
        .then((doc) => stacItemTime(JSON.parse(doc), url, layer.asset))
        .catch(() => undefined),
    ),
  );
  return {
    values: [
      ...[...trusted].map((l) => ({ time: l.datetime!, param: stacAssetRef(l.url, layer.asset) })),
      ...items.flatMap((i) => (i ? [{ time: i.datetime, param: i.href }] : [])),
    ],
  };
}
