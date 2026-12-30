import type { Map as MapLibreMap } from "maplibre-gl";
import { onScopeDispose, ref, type ShallowRef, watch } from "vue";

/**
 * Counts tile requests the provider REFUSED for this pane — 401 and 403 on a bad or unauthorised
 * key, 429 on a rate limit, 5xx from the service.
 *
 * That list is the whole scope, and it is narrower than it sounds. This deliberately does not
 * report missing coverage, because it cannot: MapLibre swallows 404 tile errors outright
 * (`SourceCache._loadTile` fires the error event only `if (err.status !== 404)`), so a pane past
 * its provider's coverage reports zero. Nor can it see the worst shape, a 200 carrying a picture
 * of nothing — EOX answers outside its coverage with a transparent PNG, Esri with a grey "Map data
 * not yet available" JPEG, and both are valid images. `pnpm run probe-tiles` is what catches those,
 * and the registry's measured `maxzoom` values are what keep users away from them.
 *
 * What is left is still worth having: a wrong key pasted into Settings is otherwise a black pane
 * with no explanation, since the missing-key overlay only covers a key that is absent. Verified
 * against a deliberately invalid Mapbox token: four 401s, four counted.
 */
export function usePaneTiles(map: ShallowRef<MapLibreMap | undefined>) {
  const failed = ref(0);

  let subscriptions: { unsubscribe: () => void }[] = [];

  function detach() {
    for (const subscription of subscriptions) subscription.unsubscribe();
    subscriptions = [];
  }

  watch(
    map,
    (instance) => {
      detach();
      failed.value = 0;
      if (!instance) return;

      subscriptions = [
        instance.on("error", (event) => {
          // Only a source's failures are counted, its tiles or the document describing them. A map's icons
          // fail through the same event, and would make this number mean two different things at once.
          const { error, sourceId } = event as { error?: { status?: number }; sourceId?: string };
          if (sourceId === undefined) return;
          const status = error?.status;
          if (typeof status === "number" && status >= 400) failed.value += 1;
        }),
      ];
    },
    { immediate: true },
  );

  onScopeDispose(detach);

  /**
   * Called by the pane as it starts fetching a different picture, since the failures so far no
   * longer describe what will be on screen. Not tied to `styledata`: a double-buffered Time step
   * fires that as it adds and removes layers, and resetting then would wipe the new Time's own
   * refusals, which is exactly how a bad key shows itself.
   */
  function reset() {
    failed.value = 0;
  }

  return { failed, reset };
}
