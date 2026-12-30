# Generic source kinds, with Times discovered from the service

One registry lists every Layer the app ships, from every Provider (the user can add more at runtime:
see ADR 0005), and how a Layer becomes pixels is decided only by a protocol-level kind: `xyz`,
`style`, `wmts`, `wms`, `cog`, `stac`. There is no GIBS kind and no per-Provider adapter. We
considered both; they turned out unnecessary because GIBS is standard WMTS and its capabilities
already carry the one thing an adapter would have computed: which Times exist. Tile templates stay
declared in the registry rather than read from capabilities, so a Layer still renders when its
capabilities cannot be fetched (GIBS publishes no RESTful `ResourceURL` anyway).

Time-aware Layers discover their Times from the service at runtime (WMTS and WMS capabilities,
STAC items) and fall back to declared rules only where a service publishes nothing. Declared rules
computed from the clock looked simpler and were wrong in practice: PACE OCI lags about four days,
GOES keeps a rolling 90 days with missing slots, and the satvis mosaic keeps five hours, so
"yesterday" or "now minus N" lands on a 404 and a black Pane. A WMTS Layer is asked about through
its own DescribeDomains document (under 3 KB) where the service has one, and only when a Pane or the
picker needs it. The GIBS capabilities document lists the same Times for every layer at once, but it
is 6.5 MB, and waiting for it held the first tile back by up to ten seconds, so it is the fallback.

One document format needs translating before it is a `style`: Mapbox's names its tiles, fonts and
icons with `mapbox://` addresses, which MapLibre does not resolve. `api/styles.ts` swaps in Mapbox's
https equivalents as it fetches one (`lib/layers/mapboxStyle.ts`). That is about how the document is
written, not a Mapbox kind: what comes out is an ordinary style, and nothing after the fetch knows.

## Considered options

- **Per-Provider factories** (`gibs({...})` expanding to full entries): shorter entries, but
  provider code in the registry, and a `wmts` entry is already about as short.
- **A general COG decoder versus a pass-through for Web Mercator-aligned COGs**: we start with
  the general decoder (`maplibre-cog-protocol`) and fall back to the pass-through only if it
  cannot decode WebP-compressed tiles.
