import { cogProtocol, getCogMetadata } from "@geomatico/maplibre-cog-protocol";

import { shareDecodedBlocks } from "@/lib/cogBlocks";
import type { WorkerCall, WorkerReply } from "@/lib/workerClient";

/**
 * Reads Cloud-Optimised GeoTIFFs off the main thread. See `api/cog.ts` for the other end.
 *
 * geotiff.js only sends some compressions to its own workers. WebP, which the satvis mosaic uses, it
 * decodes wherever it was called from, through a canvas readback of every 512 px block, and the
 * protocol then colours all 65,536 pixels of a tile there too.
 */

shareDecodedBlocks();

const methods: Record<string, (arg: never) => Promise<unknown>> = {
  load: (request: { url: string; type: "json" | "image" }) => cogProtocol(request),
  metadata: (url: string) => getCogMetadata(url),
};

/** A worker's own `postMessage`, which the DOM types describe as a window's. */
const post = globalThis.postMessage as unknown as (reply: WorkerReply, transfer?: Transferable[]) => void;

addEventListener("message", ({ data: { id, method, arg } }: MessageEvent<WorkerCall>) => {
  methods[method]!(arg as never).then(
    (value) => {
      // A decoded tile is handed over rather than copied.
      const data = (value as { data?: unknown } | undefined)?.data;
      post({ id, ok: true, value }, data instanceof ImageBitmap ? [data] : []);
    },
    (error: unknown) => post({ id, ok: false, message: error instanceof Error ? error.message : String(error) }),
  );
});
