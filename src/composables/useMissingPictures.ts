import { shallowRef } from "vue";

import { fetchText, isGone } from "@/api/discovery";
import { readStacAsset } from "@/lib/layers/discovery";

/**
 * Pictures a catalogue lists but does not have.
 *
 * A STAC Layer's Times come from its collection's links, so an item deleted since, or one without
 * the Layer's asset, is only found out as it is read. Its reference is kept here and `useTimeDomain`
 * leaves that Time out, which moves a pane showing it to the picture before.
 */
const missing = shallowRef<ReadonlySet<string>>(new Set());

export function useMissingPictures() {
  return { missing };
}

const RETRY_MS = 1000;

/**
 * The COG a STAC reference names. Anything but a definite "not there" is tried once more: a dropped
 * connection says nothing about the picture, and must not take its Time away.
 */
export async function locatePicture(ref: string, read: (ref: string) => Promise<string> = (r) => readStacAsset(r, fetchText)): Promise<string> {
  try {
    return await read(ref).catch(async (error: unknown) => {
      if (isGone(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      return read(ref);
    });
  } catch (error) {
    if (!isGone(error)) throw error;
    missing.value = new Set([...missing.value, ref]);
    // Without the status, which would count against the picture the pane moves on to.
    throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
  }
}
