import { describe, expect, it } from "vitest";

import {
  type DiscoverableLayer,
  discoverTimes,
  readStacAsset,
  stacAssetRef,
  stacItemTime,
  stacItemLinks,
  wmsTimeValues,
  wmtsDomainsUrl,
  wmtsDomainValues,
  wmtsTimeValues,
} from "./discovery";
import { getLayer } from "./registry";

/** Trimmed from GIBS' real capabilities: two layers, so the right block has to be found. */
const WMTS = `<Capabilities><Contents>
<Layer><ows:Title>Other</ows:Title><ows:Identifier>Other_Layer</ows:Identifier>
<Dimension><ows:Identifier>Time</ows:Identifier><Value>1999-01-01/1999-12-31/P1D</Value></Dimension></Layer>
<Layer><ows:Title>GOES-East</ows:Title><ows:Identifier>GOES-East_ABI_GeoColor</ows:Identifier>
<Dimension><ows:Identifier>Time</ows:Identifier><ows:UOM>ISO8601</ows:UOM><Default>2026-11-13T18:20:00Z</Default>
<Value>2026-08-11T02:40:00Z/2026-08-11T02:40:00Z/PT10M</Value><Value>2026-11-13T18:10:00Z/2026-11-13T18:20:00Z/PT10M</Value></Dimension>
<TileMatrixSetLink><TileMatrixSet>GoogleMapsCompatible_Level7</TileMatrixSet></TileMatrixSetLink></Layer>
<Layer><ows:Identifier>Static_Layer</ows:Identifier></Layer>
</Contents></Capabilities>`;

/** Trimmed from EUMETView's per-layer capabilities. */
const WMS = `<WMS_Capabilities><Capability><Layer><Name>rgb_geocolour</Name>
<Dimension name="time" default="2026-11-13T19:30:00Z" units="ISO8601" nearestValue="1">2024-09-23T00:00:00.000Z/2026-11-13T19:30:00.000Z/PT10M</Dimension>
</Layer></Capability></WMS_Capabilities>`;

describe("wmtsTimeValues", () => {
  it("reads the Time values of the named layer only", () => {
    expect(wmtsTimeValues(WMTS, "GOES-East_ABI_GeoColor")).toStrictEqual(["2026-08-11T02:40:00Z/2026-08-11T02:40:00Z/PT10M", "2026-11-13T18:10:00Z/2026-11-13T18:20:00Z/PT10M"]);
  });

  it("is undefined for a layer that is not there or has no Time", () => {
    expect(wmtsTimeValues(WMTS, "Missing")).toBeUndefined();
    expect(wmtsTimeValues(WMTS, "Static_Layer")).toBeUndefined();
  });
});

describe("wmtsDomainValues", () => {
  const DOMAINS = `<Domains><SpaceDomain><BoundingBox/></SpaceDomain><DimensionDomain><ows:Identifier>time</ows:Identifier><Domain>2018-01-05/2018-02-21/P1D,2018-02-24/2026-12-28/P1D</Domain><Size>2</Size></DimensionDomain></Domains>`;
  const NOW = new Date("2026-12-28T12:00:00Z");
  const viirs = getLayer("gibs.viirs.noaa20") as DiscoverableLayer;

  it("reads the Times of the one layer it describes", () => {
    expect(wmtsDomainValues(DOMAINS)).toStrictEqual(["2018-01-05/2018-02-21/P1D", "2018-02-24/2026-12-28/P1D"]);
  });

  it("is undefined when the layer has no Times, so the capabilities are asked instead", () => {
    expect(wmtsDomainValues("<Domains></Domains>")).toBeUndefined();
    expect(wmtsDomainValues(DOMAINS.replace(/<Domain>.*<\/Domain>/, "<Domain></Domain>"))).toBeUndefined();
    expect(wmtsDomainValues(DOMAINS.replace(/<Domain>.*<\/Domain>/, "<Domain>unknown</Domain>"))).toBeUndefined();
    // Steps `time.ts` cannot read, which would leave the Layer without a Time.
    for (const step of ["P0D", "PT0M", "P1M"]) expect(wmtsDomainValues(DOMAINS.replaceAll("P1D", step))).toBeUndefined();
  });

  it("asks a rolling archive only for the days it keeps", () => {
    expect(wmtsDomainsUrl("https://s.test/{RANGE}.xml", undefined, NOW)).toBe("https://s.test/all.xml");
    expect(wmtsDomainsUrl("https://s.test/{RANGE}.xml", 90, NOW)).toBe("https://s.test/2026-09-19--2026-12-29.xml");
  });

  it("never fetches the capabilities while the layer's own document answers", async () => {
    const asked: string[] = [];
    const found = await discoverTimes(viirs, (url) => (asked.push(url), Promise.resolve(DOMAINS)), NOW);
    expect(found).toStrictEqual({ intervals: ["2018-01-05/2018-02-21/P1D", "2018-02-24/2026-12-28/P1D"] });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/GoogleMapsCompatible_Level9/all/all.xml");
  });

  it("falls back to the capabilities when that document cannot be fetched", async () => {
    const capabilities = WMTS.replaceAll("GOES-East_ABI_GeoColor", "VIIRS_NOAA20_CorrectedReflectance_TrueColor");
    const found = await discoverTimes(viirs, (url) => (url.endsWith("WMTSCapabilities.xml") ? Promise.resolve(capabilities) : Promise.reject(new Error("503"))), NOW);
    expect(found).toMatchObject({ intervals: expect.arrayContaining(["2026-11-13T18:10:00Z/2026-11-13T18:20:00Z/PT10M"]) });
  });
});

describe("wmsTimeValues", () => {
  it("finds a workspace-prefixed layer under its bare name", () => {
    expect(wmsTimeValues(WMS, "mtg_fd:rgb_geocolour")).toStrictEqual(["2024-09-23T00:00:00.000Z/2026-11-13T19:30:00.000Z/PT10M"]);
  });

  it("is undefined when the layer is not described", () => {
    expect(wmsTimeValues(WMS, "msg_fes:rgb_natural")).toBeUndefined();
  });

  it("never borrows the next layer's Times for a layer that has none", () => {
    const xml = `<Capability><Layer>
<Layer><Name>static_layer</Name><Title>No time</Title></Layer>
<Layer><Name>timed_layer</Name><Dimension name="time">2026-01-01/2026-01-02/P1D</Dimension></Layer>
</Layer></Capability>`;
    expect(wmsTimeValues(xml, "static_layer")).toBeUndefined();
    expect(wmsTimeValues(xml, "timed_layer")).toStrictEqual(["2026-01-01/2026-01-02/P1D"]);
  });
});

describe("STAC", () => {
  const collectionUrl = "https://s.test/geo/mosaic/collection.json";

  it("resolves item links against the collection and drops the duplicates a generator wrote", () => {
    const collection = {
      links: [
        { rel: "root", href: "../catalog.json" },
        { rel: "item", href: "./2026/11/13/a.json" },
        { rel: "item", href: "./2026/11/13/a.json" },
        { rel: "item", href: "https://other.test/b.json" },
      ],
    };
    expect(stacItemLinks(collection, collectionUrl)).toStrictEqual([{ url: "https://s.test/geo/mosaic/2026/11/13/a.json" }, { url: "https://other.test/b.json" }]);
  });

  it("reads an item's moment and its asset's absolute URL", () => {
    const item = { properties: { datetime: "2026-11-13T19:00:00Z" }, assets: { image: { href: "./a.tif" } } };
    expect(stacItemTime(item, "https://s.test/geo/mosaic/2026/11/13/a.json", "image")).toStrictEqual({
      datetime: "2026-11-13T19:00:00Z",
      href: "https://s.test/geo/mosaic/2026/11/13/a.tif",
    });
  });

  const mosaic = getLayer("satvis.georing") as DiscoverableLayer & { collection: string };
  const item = { properties: { datetime: "2026-11-13T19:00:00Z" }, assets: { image: { href: "./a.tif" } } };

  it("reads only the newest item when the links say when each one is", async () => {
    const asked: string[] = [];
    const links = Array.from({ length: 900 }, (_, i) => ({ rel: "item", href: `./${i}.json`, datetime: new Date(Date.UTC(2026, 0, 1, i)).toISOString() }));
    const found = await discoverTimes(mosaic, (url) => (asked.push(url), Promise.resolve(JSON.stringify({ links }))), new Date());
    expect(asked).toStrictEqual([mosaic.collection, new URL("./899.json", mosaic.collection).href]);
    expect(found).toMatchObject({
      values: expect.arrayContaining([{ time: "2026-01-01T00:00:00.000Z", param: stacAssetRef(new URL("./0.json", mosaic.collection).href, "image") }]),
    });
  });

  it("reads the items when a link leaves its datetime out", async () => {
    const collection = { links: [{ rel: "item", href: "./a.json" }] };
    const found = await discoverTimes(mosaic, (url) => Promise.resolve(JSON.stringify(url === mosaic.collection ? collection : item)), new Date());
    expect(found).toStrictEqual({ values: [{ time: "2026-11-13T19:00:00Z", param: new URL("./a.tif", mosaic.collection).href }] });
  });

  /** What a collection of `links` says, whose items are `items` by file name, and the rest gone. */
  const discover = (links: { href: string; datetime: string }[], items: Record<string, unknown>) =>
    discoverTimes(
      mosaic,
      (url) => {
        if (url === mosaic.collection) return Promise.resolve(JSON.stringify({ links: links.map((l) => ({ rel: "item", ...l })) }));
        const found = items[url.split("/").at(-1)!];
        return found ? Promise.resolve(JSON.stringify(found)) : Promise.reject(new Error("404"));
      },
      new Date(),
    );
  const refTo = (file: string) => stacAssetRef(new URL(file, mosaic.collection).href, "image");
  const cog = new URL("./a.tif", mosaic.collection).href;

  it("reads the items that share a Time, so one that is gone does not take the other with it", async () => {
    const links = [
      { href: "a.json", datetime: "2026-11-13T19:00:00Z" },
      { href: "gone.json", datetime: "2026-11-13T19:00:20Z" },
      { href: "b.json", datetime: "2026-11-13T20:00:00Z" },
    ];
    expect(await discover(links, { "a.json": item })).toStrictEqual({
      values: [
        { time: "2026-11-13T20:00:00Z", param: refTo("b.json") },
        { time: "2026-11-13T19:00:00Z", param: cog },
      ],
    });
  });

  it("believes the items where the links say something else", async () => {
    expect(await discover([{ href: "a.json", datetime: "2026-12-01T00:00:00Z" }], { "a.json": item })).toStrictEqual({ values: [{ time: "2026-11-13T19:00:00Z", param: cog }] });
    // The same moment written another way is no disagreement, and nor is an item that is gone.
    const links = [{ href: "a.json", datetime: "2026-11-13T19:00:00Z" }];
    const trusted = { values: [{ time: "2026-11-13T19:00:00Z", param: refTo("a.json") }] };
    expect(await discover(links, { "a.json": { ...item, properties: { datetime: "2026-11-13T19:00:00.000+00:00" } } })).toStrictEqual(trusted);
    expect(await discover(links, {})).toStrictEqual(trusted);
  });

  it("finds the asset a reference names once it is drawn", async () => {
    const ref = stacAssetRef("https://s.test/geo/a.json", "image");
    await expect(readStacAsset(ref, () => Promise.resolve(JSON.stringify(item)))).resolves.toBe("https://s.test/geo/a.tif");
    await expect(readStacAsset(stacAssetRef("https://s.test/geo/a.json", "b1"), () => Promise.resolve(JSON.stringify(item)))).rejects.toMatchObject({ status: 404 });
    await expect(readStacAsset(ref, () => Promise.resolve("<html>"))).rejects.toMatchObject({ status: 404 });
  });

  it("skips an item without the asset or a datetime", () => {
    expect(stacItemTime({ properties: {}, assets: { image: { href: "a.tif" } } }, collectionUrl, "image")).toBeUndefined();
    expect(stacItemTime({ properties: { datetime: "2026-11-13T19:00:00Z" }, assets: {} }, collectionUrl, "image")).toBeUndefined();
  });
});
