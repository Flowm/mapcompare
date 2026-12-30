import type { Layer, PaneLayer, Wordmark } from "./types";
import { WAYBACK_RELEASES } from "./waybackReleases";

/**
 * The Layer catalogue: every Layer from every Provider, in one list.
 *
 * Every `maxzoom` here was established by requesting real tiles at SEVERAL points on different
 * continents and walking the zoom up — NOT by reading documentation. Documented ceilings lie:
 * VersaTiles' own TileJSON advertises 19 and stops at 17.
 *
 * Watch for 404 and for the 200 that carries a picture of nothing. Esri answers past its
 * coverage with a grey "Map data not yet available" JPEG, which is a valid full-size image and
 * therefore invisible to every error path in the app; probing one European city would have
 * declared z20 fine while Tokyo went grey. `coverageNote` is where a non-uniform reach gets
 * written down, and it is what the pane badge shows.
 *
 * Every `tileSize` was established by reading the pixel dimensions out of a returned tile.
 * This is the most dangerous field in the file, because a wrong value renders plausible
 * imagery one zoom level off instead of failing.
 *
 * `pnpm run probe-tiles` re-checks both against the live services.
 *
 * Licence tiers are not decoration. Three sharp edges are encoded here deliberately:
 *   - Esri's keyless endpoints are licensed for use inside ArcGIS products, not here.
 *     `arcgis.imagery` is the licensed route to the same imagery.
 *   - Sentinel-2 cloudless is CC BY-NC-SA 4.0: non-commercial AND share-alike.
 *   - Mapbox bills per tile request via MapLibre and requires their wordmark.
 *   - MapTiler requires their logo too on a free-tier key.
 */

const OSM = '<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * The two wordmarks the catalogue is required to display. See `Wordmark` for why they exist at all.
 *
 * Each asset is the vendor's own artwork copied verbatim into `public/logos/`, so what is shown is
 * what they published:
 *   - `mapbox.svg` is decoded from the `data:` URI in `mapbox-gl.css`'s `.mapboxgl-ctrl-logo`,
 *     i.e. the exact mark Mapbox GL JS draws on its own maps.
 *   - `maptiler.svg` is `https://api.maptiler.com/resources/logo.svg`, the file MapTiler's
 *     attribution guide tells you to embed.
 *
 * Both are drawn white with a dark outline precisely so they stay legible over imagery, which is
 * why neither gets a background plate here — a plate would be styling artwork we may not style.
 */
const MAPBOX_WORDMARK: Wordmark = {
  src: "/logos/mapbox.svg",
  // Mapbox require the mark itself to link to their homepage; the text credit links elsewhere.
  href: "https://www.mapbox.com/",
  alt: "Mapbox",
  // The size Mapbox GL JS renders it at. Their docs quote a 65x20 minimum; this is the artwork's
  // own aspect at the vendor's own scale, so it is neither cropped nor stretched.
  width: 88,
  height: 23,
};

const MAPTILER_WORDMARK: Wordmark = {
  src: "/logos/maptiler.svg",
  href: "https://www.maptiler.com/",
  alt: "MapTiler",
  width: 67,
  height: 20,
};

/** Esri's copyright text, taken verbatim from the service metadata. */
const ESRI_WORLD_IMAGERY = 'Source: <a href="https://www.esri.com/">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community';
const ESRI_CLARITY = 'Source: <a href="https://www.esri.com/">Esri</a>, Vantor, Earthstar Geographics, IGN, and the GIS User Community';
const GIBS = 'Imagery: <a href="https://worldview.earthdata.nasa.gov/">NASA EOSDIS GIBS</a> / LANCE';

/** Esri's keyless services work, but are licensed for use with ArcGIS Online/Enterprise. */
const ESRI_TERMS = {
  tier: "terms",
  note: "Esri licenses these endpoints for use inside ArcGIS Online and ArcGIS Enterprise, and not for commercial use here. Set an ArcGIS API key to use the same imagery on terms that cover you.",
  url: "https://www.esri.com/en-us/legal/terms/full-master-agreement",
} as const;

const PUBLIC_DOMAIN = {
  tier: "open",
  note: "Public domain. NASA imagery carries no reuse restrictions; the credit is a courtesy.",
  url: "https://www.earthdata.nasa.gov/engage/open-data-services-software-policies",
} as const;

const GIBS_CAPABILITIES = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml";
const DAILY = 24 * 60;

/** NOAA STAR's credit for GeoColor, with CIRA named as a courtesy: the algorithm is theirs. */
const GOES =
  'GeoColor: <a href="https://www.star.nesdis.noaa.gov/">NOAA/NESDIS/STAR</a>, CSU/CIRA. Imagery via <a href="https://worldview.earthdata.nasa.gov/">NASA EOSDIS GIBS</a>';

const NOAA_OPEN = {
  tier: "open",
  note: "US government imagery. NOAA STAR lets you use it as you wish, as long as they are credited.",
  url: "https://www.star.nesdis.noaa.gov/star/productdisclaimer.php",
} as const;

/** EUMETView's RGBs are "Advanced Image Products", which EUMETSAT's Data Policy makes Core data. */
const EUMETSAT_CORE = {
  tier: "open",
  note: "EUMETSAT Core data: free and unrestricted under CC BY 4.0, commercial use included, however recent the picture.",
  url: "https://www-cdn.eumetsat.int/files/2026-01/45173%20-%20Data_Policy.pdf",
} as const;

const OPENFREEMAP = `<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from ${OSM}`;

const OPENFREEMAP_LICENCE = {
  tier: "open",
  note: "Open data under ODbL, served free with no key and no usage limits.",
  url: "https://openfreemap.org/",
} as const;

/**
 * Everything after the VersaTiles link is the credit of their land cover source, copied exactly. The
 * styles declare it inline, and an exact copy is what keeps it from being shown twice.
 */
const VERSATILES_MAP =
  '<a href="https://versatiles.org/">VersaTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap contributors</a> · <a href="https://esa-worldcover.org/en/data-access">ESA WorldCover 2021</a> (<a href="http://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)';

const VERSATILES_MAP_LICENCE = {
  tier: "open",
  note: "OpenStreetMap data under ODbL and ESA land cover under CC BY 4.0. Reuse freely with the credit shown.",
  url: "https://versatiles.org/sources/",
} as const;

const METERED = (freeTier: string) =>
  ({
    tier: "metered",
    note: `Every tile you load is billed against your own key. Free allowance: ${freeTier}.`,
    url: "",
  }) as const;

/**
 * All three links are mandatory and are given in Mapbox's own attribution snippet — the feedback link
 * included, and bold, which is how they publish it. Dropping "Improve this map" is as much a breach
 * as dropping the copyright line.
 */
const MAPBOX_CREDIT = `© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © ${OSM} <strong><a href="https://apps.mapbox.com/feedback/">Improve this map</a></strong>`;

const MAPTILER_LICENCE = {
  ...METERED("100,000 requests/month"),
  url: "https://www.maptiler.com/terms/cloud/",
  note: "Every tile you load is billed against your own key. Free allowance: 100,000 requests/month, for non-commercial use. MapTiler require their logo on the map on the free tier, which is why it is shown; paid plans may remove it.",
} as const;

export const LAYERS: readonly Layer[] = [
  // ---------------------------------------------------------------- global, keyless, open
  {
    id: "versatiles.satellite",
    label: "VersaTiles Satellite",
    provider: "versatiles",
    category: "basemap",
    kind: "xyz",
    // Absolute template on purpose. Do NOT point MapLibre at the TileJSON: /tiles/satellite
    // returns 500, and /tiles/satellite/tiles.json declares a RELATIVE `tiles` array.
    tiles: ["https://tiles.versatiles.org/tiles/satellite/{z}/{x}/{y}"],
    tileSize: 512,
    minzoom: 0,
    // TileJSON claims 19. Measured: z18 404s over Amsterdam, Vienna and Zermatt, and z13
    // 404s over San Francisco, Tokyo, Dubai and Sydney. The high-res layer is a mosaic of
    // European national orthophotos; everything else falls back to ~10 m Sentinel-2, which
    // runs out around z12. Declaring 17 keeps Europe sharp and lets the tile-error badge
    // explain the rest rather than MapLibre spraying 404s.
    maxzoom: 17,
    coverageNote: "8-50 cm across Europe, ~10 m elsewhere. Expect missing tiles above z12 outside Europe.",
    note: "European national orthophotos over a global Sentinel-2 fallback. The only keyless layer here that is safe for commercial use.",
    attribution: '<a href="https://versatiles.org/sources/">VersaTiles sources</a>',
    licence: {
      tier: "open",
      note: "Every source in the mosaic is CC BY 4.0, CC0, DL-DE or another open government licence. Reuse freely with the credit shown.",
      url: "https://versatiles.org/sources/",
    },
  },

  // ------------------------------------------------------- global, keyless, licence caveat
  {
    id: "esri.imagery",
    label: "Esri World Imagery",
    provider: "esri",
    category: "basemap",
    kind: "xyz",
    // {z}/{y}/{x} is Esri's ArcGIS tile path order. This is NOT TMS — the y axis still
    // counts from the top, so `scheme` must stay at its xyz default.
    tiles: ["https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    tileSize: 256,
    minzoom: 0,
    // Well below what the server will hand out, for a reason worth stating plainly: past its
    // local coverage Esri does not 404, it answers 200 with a 2.5 KB grey JPEG reading "Map
    // data not yet available". That tile is byte-identical the world over, it is a valid
    // full-size image, and nothing downstream can tell it from imagery — the tile-error badge
    // cannot fire, so a grey pane reads as a broken app rather than as a coverage limit.
    //
    // Measured over 3x3 tile blocks: z19 is real imagery over Amsterdam, Manhattan, Munich,
    // Tokyo, Dubai and Sao Paulo alike. z20 is the grey placeholder over Munich, Tokyo, Dubai
    // and Sao Paulo, and real only over Amsterdam, Manhattan, San Francisco, Zermatt and
    // Sydney. So 19 is the honest ceiling for populated ground; the few cities with true z20
    // lose one level of sharpness, which the overzoom badge states, and that is far the
    // better failure. Wilderness runs out earlier still — see coverageNote.
    maxzoom: 19,
    coverageNote:
      "Real imagery to z19 over populated ground, z17 over wilderness. Past its coverage Esri returns a grey 'Map data not yet available' tile with a 200, not an error.",
    note: "30 cm-1 m commercial imagery worldwide, 15 cm in some cities. The de facto reference everyone compares against.",
    attribution: ESRI_WORLD_IMAGERY,
    licence: ESRI_TERMS,
  },
  {
    id: "esri.clarity",
    label: "Esri World Imagery (Clarity)",
    provider: "esri",
    category: "basemap",
    kind: "xyz",
    tiles: ["https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    tileSize: 256,
    minzoom: 0,
    // Honest 404s here rather than World Imagery's grey placeholder — but a 404 is not the soft
    // landing it sounds like. MapLibre suppresses the error event for 404 tiles entirely
    // (SourceCache._loadTile: `if (err.status !== 404)`), so nothing reaches the "tiles missing"
    // badge, and a pane whose tiles all 404 goes flat black with no explanation at all. The
    // ceiling therefore has to sit where coverage really is, not where it peaks.
    //
    // Clarity is a curated set of scenes, not a seamless mosaic. Measured over twelve points:
    // z18 serves at every city tried, z19 already 404s over Munich, Zermatt and Venice, and z20
    // survives only over Amsterdam and Manhattan. So 18, and let the overzoom badge explain the
    // rest — a badge that works.
    maxzoom: 18,
    coverageNote: "Patchy above z18 — a curated selection of scenes, not a seamless mosaic. Thins out first over wilderness, where even z18 is missing.",
    note: "The same archive with a different vintage selection — often a sharper or older frame than World Imagery over the same ground.",
    attribution: ESRI_CLARITY,
    licence: ESRI_TERMS,
  },
  {
    id: "esri.wayback",
    label: "Esri Wayback",
    provider: "esri",
    category: "basemap",
    kind: "xyz",
    // {TIME} receives the snapshot's OPAQUE INTEGER release id, not its date — see
    // waybackReleases.ts. The Time is the date; the id is only what the service calls it.
    //
    // Probing this with `curl` without -L looks broken: most releases answer 301 for most
    // tiles, because Wayback redirects to whichever release last *changed* that tile. The
    // redirect carries `Access-Control-Allow-Origin: *` and a 24 h Cache-Control, and
    // browsers follow it transparently. Verified: release 4756 -> 11060 -> 200 image/jpeg.
    // This is correct behaviour. Do not "fix" it.
    tiles: ["https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{TIME}/{z}/{y}/{x}"],
    tileSize: 256,
    minzoom: 0,
    // The same archive as esri.imagery, but served over WMTS, which 404s past its coverage
    // instead of returning that layer's silent grey placeholder. Measured over twelve points:
    // z19 serves at every city tried, including Munich and Venice where Clarity has already
    // given up; z20 serves only over Amsterdam, Manhattan, San Francisco, Zermatt, Sydney and
    // Lake Mead. A 404 here means a black pane, not a badge (see esri.clarity), so 19.
    maxzoom: 19,
    coverageNote: "Real imagery to z19 over populated ground; thinner over wilderness, where it runs out around z17.",
    note: "A time machine over World Imagery: one dated snapshot per year back to 2014. Put two years in two panes and watch a city get built.",
    attribution: ESRI_WORLD_IMAGERY,
    licence: ESRI_TERMS,
    time: { precision: "day", label: "Snapshot", values: WAYBACK_RELEASES },
  },
  {
    id: "eox.s2cloudless",
    label: "Sentinel-2 cloudless",
    provider: "eox",
    category: "basemap",
    kind: "xyz",
    tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-{TIME}_3857/default/g/{z}/{y}/{x}.jpg"],
    tileSize: 256,
    minzoom: 0,
    // The WMTS capabilities declare tile matrices 0-14, and 14 is where 10 m pixels
    // genuinely run out. EOX will answer 200 at z15 by upsampling; declaring 14 keeps the
    // overzoom honest and visible in the pane badge.
    maxzoom: 14,
    note: "10 m cloud-free annual composite, eight vintages from 2018. Genuinely global and genuinely cloud-free, which no commercial layer here manages.",
    // EOX require this wording verbatim, with the year of the composite substituted.
    attribution: 'EOxCloudless {YEAR} <a href="https://cloudless.eox.at">cloudless.eox.at</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data {YEAR})',
    licence: {
      tier: "restricted",
      note: "CC BY-NC-SA 4.0. Non-commercial use only, and derivatives must share alike. A commercial licence is available from EOX.",
      url: "https://cloudless.eox.at/documentation/license",
    },
    time: {
      precision: "year",
      label: "Vintage",
      // Measured: 2016 404s outright, and 2017 exists but covers EUROPE ONLY. Everywhere else
      // it answers 200 with a 116-byte fully transparent PNG — note the PNG, even though the
      // request asks for .jpg. That renders as an empty pane indistinguishable from a broken
      // one, and because the status is 200 no tile-error handler can catch it, so 2017 is left
      // out rather than shipped as a trap. 2018 onwards are genuinely global (verified at the
      // Aral Sea, Lake Mead, Nebraska, the Congo Basin and the Sahara).
      values: [{ time: "2018" }, { time: "2019" }, { time: "2020" }, { time: "2021" }, { time: "2022" }, { time: "2023" }, { time: "2024" }, { time: "2025" }],
    },
  },

  // ---------------------------------------------------- daily LEO swaths, public domain
  //
  // Every GIBS Layer asks for its own Times (`domains`, under 3 KB), so missing days are skipped
  // rather than drawn black, and a late composite is never "latest". The capabilities document
  // describes all 1,330 layers in 6.5 MB, so it is only the fallback for when that cannot be
  // fetched, and the declared series the fallback after it.
  //
  // "Level9" means nine matrices, 0-8 — but the service does serve z9 and rejects z10. Measured,
  // not inferred from the name; Level7 layers likewise serve z7.
  //
  // PACE OCI is left out on purpose (ADR 0001): its daily composite has wide swath gaps and stops
  // short of the winter hemisphere's mid-latitudes, so in November its z7 tile over Amsterdam is
  // empty. A blank pane reads as a broken app.
  {
    id: "gibs.viirs.noaa20",
    label: "VIIRS NOAA-20 true colour",
    provider: "nasa-gibs",
    category: "satellite",
    orbit: "leo",
    kind: "wmts",
    capabilities: GIBS_CAPABILITIES,
    layer: "VIIRS_NOAA20_CorrectedReflectance_TrueColor",
    domains: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/all/{RANGE}.xml",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/{TIME}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg"],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 9,
    note: "Yesterday's Earth at 375 m. Clouds, smoke plumes and dust storms exactly as they were, which every basemap deliberately hides.",
    attribution: GIBS,
    licence: PUBLIC_DOMAIN,
    time: { precision: "day", label: "Date", series: { stepMinutes: DAILY, earliest: "2018-01-05" } },
  },
  {
    id: "gibs.viirs.noaa21",
    label: "VIIRS NOAA-21 true colour",
    provider: "nasa-gibs",
    category: "satellite",
    orbit: "leo",
    kind: "wmts",
    capabilities: GIBS_CAPABILITIES,
    layer: "VIIRS_NOAA21_CorrectedReflectance_TrueColor",
    domains: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/VIIRS_NOAA21_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/all/{RANGE}.xml",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA21_CorrectedReflectance_TrueColor/default/{TIME}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg"],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 9,
    note: "NOAA-20's twin, half an orbit behind it: the same sensor over the same day, with the gaps between swaths in different places.",
    attribution: GIBS,
    licence: PUBLIC_DOMAIN,
    time: { precision: "day", label: "Date", series: { stepMinutes: DAILY, earliest: "2023-02-10" } },
  },
  {
    id: "gibs.modis.terra",
    label: "MODIS Terra true colour",
    provider: "nasa-gibs",
    category: "satellite",
    orbit: "leo",
    kind: "wmts",
    capabilities: GIBS_CAPABILITIES,
    layer: "MODIS_Terra_CorrectedReflectance_TrueColor",
    domains: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/MODIS_Terra_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/all/{RANGE}.xml",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/{TIME}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg"],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 9,
    note: "The same idea at 250 m, but the archive reaches back to February 2000. Morning overpass.",
    attribution: GIBS,
    licence: PUBLIC_DOMAIN,
    time: { precision: "day", label: "Date", series: { stepMinutes: DAILY, earliest: "2000-02-24" } },
  },
  {
    id: "gibs.modis.aqua",
    label: "MODIS Aqua true colour",
    provider: "nasa-gibs",
    category: "satellite",
    orbit: "leo",
    kind: "wmts",
    capabilities: GIBS_CAPABILITIES,
    layer: "MODIS_Aqua_CorrectedReflectance_TrueColor",
    domains: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/MODIS_Aqua_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/all/{RANGE}.xml",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Aqua_CorrectedReflectance_TrueColor/default/{TIME}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg"],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 9,
    note: "Terra's afternoon partner since 2002. Put the two side by side and watch a morning's clouds build into an afternoon's storms.",
    attribution: GIBS,
    licence: PUBLIC_DOMAIN,
    time: { precision: "day", label: "Date", series: { stepMinutes: DAILY, earliest: "2002-07-03" } },
  },
  // ------------------------------------------------------ geostationary, every few minutes
  {
    id: "gibs.goes.east",
    label: "GOES-East GeoColor",
    provider: "nasa-gibs",
    category: "satellite",
    orbit: "geo",
    kind: "wmts",
    capabilities: GIBS_CAPABILITIES,
    layer: "GOES-East_ABI_GeoColor",
    domains: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/GOES-East_ABI_GeoColor/default/GoogleMapsCompatible_Level7/all/{RANGE}.xml",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_GeoColor/default/{TIME}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png"],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 7,
    probePoint: { lat: -5, lon: -60, name: "Amazon" },
    coverageNote: "One disk centred on 75°W: the Americas and the Atlantic. Nothing beyond about 150°W or 0°.",
    note: "GOES-19 every ten minutes, day and night: true colour by day, infrared clouds over city lights by night. GIBS keeps the last 90 days.",
    attribution: GOES,
    licence: NOAA_OPEN,
    time: { precision: "minute", label: "Time", series: { stepMinutes: 10, latencyMinutes: 60, retentionDays: 90 } },
  },
  {
    id: "gibs.goes.west",
    label: "GOES-West GeoColor",
    provider: "nasa-gibs",
    category: "satellite",
    orbit: "geo",
    kind: "wmts",
    capabilities: GIBS_CAPABILITIES,
    layer: "GOES-West_ABI_GeoColor",
    domains: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/GOES-West_ABI_GeoColor/default/GoogleMapsCompatible_Level7/all/{RANGE}.xml",
    tiles: ["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-West_ABI_GeoColor/default/{TIME}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png"],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 7,
    probePoint: { lat: 20, lon: -155, name: "Hawaii" },
    coverageNote: "One disk centred on 137°W: the Pacific, western Americas and Hawaii.",
    note: "GOES-18 over the Pacific, every ten minutes, day and night. The overlap with GOES-East over the Rockies is a ready-made comparison of two copies of one instrument.",
    attribution: GOES,
    licence: NOAA_OPEN,
    time: { precision: "minute", label: "Time", series: { stepMinutes: 10, latencyMinutes: 60, retentionDays: 90 } },
  },
  {
    id: "eumetsat.mtg.geocolour",
    label: "Meteosat-12 GeoColour",
    provider: "eumetsat",
    category: "satellite",
    orbit: "geo",
    kind: "wms",
    // EUMETView's WMTS endpoint answers 400 "Error getting coverage reader"; WMS is the only
    // working route. The per-layer capabilities are 6.5 KB where the service-wide ones are
    // megabytes.
    url: "https://view.eumetsat.int/geoserver/ows",
    layers: "mtg_fd:rgb_geocolour",
    capabilities: "https://view.eumetsat.int/geoserver/mtg_fd/rgb_geocolour/ows?service=WMS&version=1.3.0&request=GetCapabilities",
    tileSize: 256,
    minzoom: 0,
    maxzoom: 7,
    probePoint: { lat: 10, lon: 20, name: "Chad" },
    coverageNote: "One disk centred on 0°: Europe, Africa and the Atlantic. Nothing beyond about 80° east or west.",
    note: "Meteosat Third Generation's imager every ten minutes, day and night. The only geostationary view of Europe here.",
    attribution: '© <a href="https://www.eumetsat.int/">EUMETSAT</a> {YEAR} (CC BY 4.0)',
    licence: EUMETSAT_CORE,
    time: { precision: "minute", label: "Time", series: { stepMinutes: 10, latencyMinutes: 30, earliest: "2024-09-23" } },
  },
  {
    id: "eumetsat.georing.natural",
    label: "Geostationary ring natural colour",
    provider: "eumetsat",
    category: "satellite",
    orbit: "geo",
    kind: "wms",
    // EUMETSAT product EO:EUM:DAT:0336. A daylight-only RGB, which the catalogue otherwise leaves
    // out (docs/adr/0001): kept because it is the only whole-Earth geostationary archive here,
    // every three hours back to June 2021.
    url: "https://view.eumetsat.int/geoserver/ows",
    layers: "mumi:wideareacoverage_rgb_natural",
    capabilities: "https://view.eumetsat.int/geoserver/mumi/wideareacoverage_rgb_natural/ows?service=WMS&version=1.3.0&request=GetCapabilities",
    tileSize: 256,
    minzoom: 0,
    // About 3 km pixels: z6 still carries detail, z7 is visibly upsampled.
    maxzoom: 6,
    daylightOnly: true,
    coverageNote: "The whole Earth between the polar caps, but only where the sun is up: the night side of every picture is black.",
    note: "Meteosat (0° and Indian Ocean), GOES-East, GOES-West and Himawari-9 joined into one natural-colour picture every three hours, back to June 2021. Natural colour needs sunlight, so half the planet is always dark.",
    attribution: '© <a href="https://www.eumetsat.int/">EUMETSAT</a> {YEAR} (CC BY 4.0), with GOES data from NOAA and Himawari-9 data from JMA',
    licence: EUMETSAT_CORE,
    time: { precision: "minute", label: "Time", series: { stepMinutes: 3 * 60, latencyMinutes: 3 * 60, earliest: "2021-06-03" } },
  },
  {
    id: "satvis.georing",
    label: "Geostationary ring mosaic",
    provider: "satvis",
    category: "satellite",
    orbit: "geo",
    kind: "stac",
    collection: "https://s.satvis.space/geo/mosaic/collection.json",
    asset: "image",
    minzoom: 0,
    // The COG's own tiling: GoogleMapsCompatible z7 at 512 px, which is z8 in 256 px tiles.
    maxzoom: 8,
    coverageNote: "The whole Earth between the polar caps; seams where the four disks meet.",
    note: "GOES-East, GOES-West, Himawari-9 and Meteosat joined into one hourly picture of the whole planet at 611 m. Only the last few hours are kept.",
    attribution: 'Contains modified EUMETSAT Meteosat data {YEAR} (CC BY 4.0); GOES: NOAA; Himawari-9: JMA via NOAA. Mosaic by <a href="https://satvis.space/">satvis</a>',
    licence: {
      tier: "open",
      note: "Built from NOAA (public domain), JMA via NOAA (free with credit) and EUMETSAT (CC BY 4.0) imagery. EUMETSAT's CC BY 4.0 is the strictest part: credit, link and say it was modified.",
      url: "https://creativecommons.org/licenses/by/4.0/",
    },
    time: { precision: "minute", label: "Time", series: { stepMinutes: 60, latencyMinutes: 30, retentionDays: 0.25 } },
  },

  // ------------------------------------------------------------------------ global, keyed
  {
    id: "mapbox.satellite",
    label: "Mapbox Satellite",
    provider: "mapbox",
    category: "basemap",
    kind: "xyz",
    tiles: ["https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token={KEY}"],
    // @2x returns 512 px tiles. Getting this wrong scales the whole layer by 2.
    tileSize: 512,
    minzoom: 0,
    // UNVERIFIED: no key was available when this was written, so this is a deliberately
    // conservative floor rather than Mapbox's documented ceiling of 22. Too low renders
    // blurry (harmless); too high renders blank (not harmless). Raise it once
    // `pnpm run probe-tiles` can run with a real key.
    maxzoom: 19,
    note: "Global imagery down to 15 cm in places, served as retina 512 px tiles.",
    attribution: MAPBOX_CREDIT,
    wordmark: MAPBOX_WORDMARK,
    licence: {
      ...METERED("750,000 raster tile requests/month"),
      url: "https://www.mapbox.com/legal/tos",
      note: "Consumed through MapLibre rather than Mapbox GL JS, each tile request bills individually under the Maps API instead of bundling into a cheaper map load. Free allowance: 750,000 requests/month. Mapbox's terms also require their wordmark, which is why it is shown.",
    },
    requiresKey: "VITE_MAPBOX_TOKEN",
    keyUrl: "https://console.mapbox.com/account/access-tokens/",
    freeTier: "750k satellite tiles/month",
  },
  {
    id: "maptiler.satellite",
    label: "MapTiler Satellite",
    provider: "maptiler",
    category: "basemap",
    kind: "style",
    styleUrl: "https://api.maptiler.com/maps/satellite/style.json?key={KEY}",
    minzoom: 0,
    // Advisory only for style Layers — the real limits come from the fetched style.
    // Drives the zoom-fit badge.
    maxzoom: 20,
    note: "Global ~50 cm imagery, colour-balanced more aggressively than Esri's.",
    // Load-bearing, not a duplicate of the vendor style: MapTiler's style.json declares its sources
    // as TileJSON `url`s, so the credit inside them never reaches our attribution control. Without
    // this string the pane would show no credit at all.
    attribution: `© <a href="https://www.maptiler.com/copyright/">MapTiler</a> © ${OSM}`,
    wordmark: MAPTILER_WORDMARK,
    licence: MAPTILER_LICENCE,
    requiresKey: "VITE_MAPTILER_KEY",
    keyUrl: "https://cloud.maptiler.com/account/keys/",
    freeTier: "100k requests/month, no card",
  },
  {
    id: "stadia.alidade_satellite",
    label: "Stadia Alidade Satellite",
    provider: "stadia",
    category: "basemap",
    kind: "xyz",
    tiles: ["https://tiles.stadiamaps.com/tiles/alidade_satellite/{z}/{x}/{y}@2x.jpg?api_key={KEY}"],
    tileSize: 512,
    minzoom: 0,
    maxzoom: 20,
    note: "30 cm imagery over 37M km2, warm-graded. The best-looking layer here, if not always the most literal.",
    attribution: `© <a href="https://stadiamaps.com/">Stadia Maps</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a> © ${OSM}`,
    licence: {
      tier: "restricted",
      note: "Free for development and non-commercial use, including academic. Commercial use needs a paid plan.",
      url: "https://stadiamaps.com/terms-of-service/",
    },
    requiresKey: "VITE_STADIA_API_KEY",
    keyUrl: "https://client.stadiamaps.com/dashboard/",
    freeTier: "free for non-commercial use",
  },
  {
    id: "arcgis.imagery",
    label: "ArcGIS Imagery (licensed)",
    provider: "esri",
    category: "basemap",
    kind: "style",
    styleUrl: "https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles/arcgis/imagery?token={KEY}",
    minzoom: 0,
    maxzoom: 19,
    note: "The same Esri imagery as the keyless entries above, but on a licence that actually covers you. One free signup.",
    attribution: `Powered by <a href="https://www.esri.com/">Esri</a> — ${ESRI_WORLD_IMAGERY}`,
    licence: {
      tier: "licensed",
      note: "Used under your own ArcGIS Location Platform licence. This is the correct route to Esri imagery outside ArcGIS products.",
      url: "https://www.esri.com/en-us/legal/terms/full-master-agreement",
    },
    requiresKey: "VITE_ARCGIS_API_KEY",
    keyUrl: "https://location.arcgis.com/",
    freeTier: "monthly free allowance, no card",
  },
  {
    id: "here.satellite",
    label: "HERE Satellite",
    provider: "here",
    category: "basemap",
    kind: "xyz",
    tiles: ["https://maps.hereapi.com/v3/base/mc/{z}/{x}/{y}/jpeg?style=satellite.day&apiKey={KEY}"],
    tileSize: 512,
    minzoom: 0,
    maxzoom: 20,
    note: "A fourth independent global imagery stack, useful mainly as a tie-breaker when Esri and Mapbox disagree.",
    attribution: '© <a href="https://legal.here.com/terms">HERE</a>',
    licence: { ...METERED("30,000 requests/month on the Base plan"), url: "https://legal.here.com/terms" },
    requiresKey: "VITE_HERE_API_KEY",
    keyUrl: "https://platform.here.com/",
    // The no-credit-card Limited plan was retired 2025-08-31, making this the
    // highest-friction key in the catalogue.
    freeTier: "30k requests/month, credit card required",
  },

  // ------------------------------------------------------------------------------- maps
  {
    id: "osm.vector",
    label: "OpenStreetMap Vector",
    provider: "osm",
    category: "map",
    kind: "style",
    // The style behind the Shortbread layer on openstreetmap.org. It names no font server, so MapLibre
    // draws its labels in the device's own fonts.
    styleUrl: "https://vector.openstreetmap.org/styles/svwd/svwd03style.json",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "OpenStreetMap's own vector map, from its own servers and rebuilt often. Labels use your device's fonts, so they differ between computers.",
    // The second link is one their tile policy asks for.
    attribution: `© ${OSM} <a href="https://www.openstreetmap.org/fixthemap">Report a map issue</a>`,
    licence: {
      tier: "open",
      note: "Open data under ODbL. The tiles come from donated servers with no guarantee: their policy allows normal viewing, and forbids bulk downloads.",
      url: "https://operations.osmfoundation.org/policies/vector/",
    },
  },
  {
    id: "openfreemap.liberty",
    label: "OpenFreeMap Liberty",
    provider: "openfreemap",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.openfreemap.org/styles/liberty",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "A colourful general-purpose street map, and where the label overlay comes from. The one to use when you need to know what you are looking at.",
    attribution: OPENFREEMAP,
    licence: OPENFREEMAP_LICENCE,
  },
  {
    id: "openfreemap.bright",
    label: "OpenFreeMap Bright",
    provider: "openfreemap",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.openfreemap.org/styles/bright",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "A classic street map, lighter than Liberty and without its raised buildings. The same tiles.",
    attribution: OPENFREEMAP,
    licence: OPENFREEMAP_LICENCE,
  },
  {
    id: "openfreemap.positron",
    label: "OpenFreeMap Positron",
    provider: "openfreemap",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.openfreemap.org/styles/positron",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "Pale grey and quiet, made to sit under other data. The same tiles as Liberty.",
    attribution: OPENFREEMAP,
    licence: OPENFREEMAP_LICENCE,
  },
  {
    id: "openfreemap.dark",
    label: "OpenFreeMap Dark",
    provider: "openfreemap",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.openfreemap.org/styles/dark",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "Near-black and sparse. The same tiles as Liberty; OpenFreeMap call this style unfinished.",
    attribution: OPENFREEMAP,
    licence: OPENFREEMAP_LICENCE,
  },
  {
    id: "versatiles.colorful",
    label: "VersaTiles Colorful",
    provider: "versatiles",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.versatiles.org/assets/styles/colorful/style.json",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "A full-colour street map from VersaTiles' own tiles, so it differs from OpenFreeMap in what it shows as well as how.",
    attribution: VERSATILES_MAP,
    licence: VERSATILES_MAP_LICENCE,
  },
  {
    id: "versatiles.graybeard",
    label: "VersaTiles Graybeard",
    provider: "versatiles",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.versatiles.org/assets/styles/graybeard/style.json",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "Colorful without the colour: the same detail in greys.",
    attribution: VERSATILES_MAP,
    licence: VERSATILES_MAP_LICENCE,
  },
  {
    id: "versatiles.eclipse",
    label: "VersaTiles Eclipse",
    provider: "versatiles",
    category: "map",
    kind: "style",
    styleUrl: "https://tiles.versatiles.org/assets/styles/eclipse/style.json",
    vector: true,
    minzoom: 0,
    maxzoom: 14,
    note: "A dark map that keeps Colorful's full detail, where OpenFreeMap Dark drops much of it.",
    attribution: VERSATILES_MAP,
    licence: VERSATILES_MAP_LICENCE,
  },
  {
    id: "maptiler.streets",
    label: "MapTiler Streets",
    provider: "maptiler",
    category: "map",
    kind: "style",
    styleUrl: "https://api.maptiler.com/maps/streets-v4/style.json?key={KEY}",
    vector: true,
    minzoom: 0,
    maxzoom: 15,
    note: "MapTiler's general street map, from their own tiles of OpenStreetMap and other data.",
    attribution: `© <a href="https://www.maptiler.com/copyright/">MapTiler</a> © ${OSM}`,
    wordmark: MAPTILER_WORDMARK,
    licence: MAPTILER_LICENCE,
    requiresKey: "VITE_MAPTILER_KEY",
    keyUrl: "https://cloud.maptiler.com/account/keys/",
    freeTier: "100k requests/month, no card",
  },
  {
    id: "maptiler.outdoor",
    label: "MapTiler Outdoor",
    provider: "maptiler",
    category: "map",
    kind: "style",
    styleUrl: "https://api.maptiler.com/maps/outdoor-v4/style.json?key={KEY}",
    vector: true,
    minzoom: 0,
    maxzoom: 15,
    note: "For hiking: contour lines, relief, trails and peaks.",
    attribution: `© <a href="https://www.maptiler.com/copyright/">MapTiler</a> © ${OSM}`,
    wordmark: MAPTILER_WORDMARK,
    licence: MAPTILER_LICENCE,
    requiresKey: "VITE_MAPTILER_KEY",
    keyUrl: "https://cloud.maptiler.com/account/keys/",
    freeTier: "100k requests/month, no card",
  },
  {
    id: "mapbox.streets",
    label: "Mapbox Streets",
    provider: "mapbox",
    category: "map",
    kind: "style",
    // v12, the last of Mapbox's classic styles. Mapbox Standard, which replaced them, needs Mapbox's
    // own renderer. See `mapboxStyle.ts` for what this one needs.
    styleUrl: "https://api.mapbox.com/styles/v1/mapbox/streets-v12?access_token={KEY}",
    vector: true,
    minzoom: 0,
    maxzoom: 16,
    note: "Mapbox's classic street map, from OpenStreetMap and their own data.",
    attribution: MAPBOX_CREDIT,
    wordmark: MAPBOX_WORDMARK,
    licence: {
      ...METERED("200,000 vector tile requests/month"),
      url: "https://www.mapbox.com/legal/tos",
      note: "Consumed through MapLibre rather than Mapbox GL JS, each tile request bills individually. Free allowance: 200,000 vector tile requests/month, counted apart from Mapbox Satellite's. Mapbox's terms also require their wordmark, which is why it is shown.",
    },
    requiresKey: "VITE_MAPBOX_TOKEN",
    keyUrl: "https://console.mapbox.com/account/access-tokens/",
    freeTier: "200k vector tiles/month",
  },
];

export const LAYER_IDS: ReadonlySet<string> = new Set(LAYERS.map((l) => l.id));

export function getLayer(id: string): Layer | undefined {
  return LAYERS.find((l) => l.id === id);
}

/**
 * The Layer whose style the label overlay is extracted from. Named here rather than duplicated as a
 * second URL literal in `api/styles.ts`, so the two always share one cached fetch.
 */
export const LABEL_OVERLAY_LAYER_ID = "openfreemap.liberty";

export function labelOverlayStyleUrl(): string {
  const layer = getLayer(LABEL_OVERLAY_LAYER_ID);
  // Loud rather than silent: without it the label toggle is broken either way, and a registry guard
  // test pins the invariant so this cannot reach a build.
  if (layer?.kind !== "style") throw new Error(`${LABEL_OVERLAY_LAYER_ID} must exist as a style Layer: the label overlay is extracted from its document`);
  return layer.styleUrl;
}

/**
 * Seeds panes that have never been chosen, and backfills when the pane count grows.
 *
 * Panes 1 and 2 are both keyless, so a fresh clone with no .env renders a real comparison
 * on first paint. Amsterdam at z16 sits inside both of their measured ceilings, so nothing
 * is blank, and the resolution gap between them is obvious without any explanatory copy.
 */
export const DEFAULT_PANE_LAYERS: readonly PaneLayer[] = [
  { layerId: "versatiles.satellite" },
  { layerId: "esri.imagery" },
  { layerId: "eox.s2cloudless" },
  { layerId: "esri.wayback" },
];
