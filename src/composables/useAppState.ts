import { useDebounceFn } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";

import type { Destination } from "@/lib/destination";
import { DEFAULT_PANE_LAYERS } from "@/lib/layers/registry";
import { momentAfter, showsMoment, timeAt, upgradeLegacyTime } from "@/lib/layers/time";
import { type PaneLayer, paneLayer } from "@/lib/layers/types";
import { type Mode, paneCountFor } from "@/lib/mode";
import type { Projection } from "@/lib/projection";
import { type AppStateSnapshot, decodeAddedLayers, decodeState, encodeState } from "@/lib/urlState";

import { DEFAULT_CAMERA, moveCamera, useCamera } from "./useCamera";
import { findLayer, knownLayerIds, useCatalogue } from "./useCatalogue";

/**
 * The app's state, as a module-level singleton, with the URL as its persistent form.
 *
 * The camera is not here — `useCamera` owns it, and this module only reads it in order to write the
 * URL and to push a deliberate group-wide move. That split is what removed the import cycle these
 * two used to have, and with it the `moveCamera` callback that three functions here took as a
 * parameter purely because they could not reach it.
 */

const { camera } = useCamera();

const { addedLayers, showFromLink, removeLayer } = useCatalogue();

/**
 * DEFAULT_PANE_LAYERS is shared readonly registry data, so every pane list is built from
 * copies. Handing the registry's own objects to a reactive ref would let a pane change mutate
 * the catalogue.
 */
function clonePaneLayer(layer: PaneLayer): PaneLayer {
  return paneLayer(layer.layerId, layer.time);
}

/**
 * Reads a link as this build understands it: an old Wayback release id becomes the snapshot's
 * ISO Time, so nothing past this point has to know ids were ever in URLs.
 */
function readUrl(search: string): AppStateSnapshot {
  // First, so the panes that name the Layers a link carries find them in the catalogue. For this
  // session only: a link is read again on every Back and Forward, and must not re-save anything.
  showFromLink(decodeAddedLayers(search));
  const decoded = decodeState(search, knownLayerIds(), DEFAULT_PANE_LAYERS, FALLBACK);
  return { ...decoded, panes: decoded.panes.map((p) => paneLayer(p.layerId, upgradeLegacyTime(findLayer(p.layerId)?.time, p.time))) };
}

const FALLBACK: AppStateSnapshot = {
  mode: "g2",
  camera: DEFAULT_CAMERA,
  panes: DEFAULT_PANE_LAYERS.slice(0, 2).map(clonePaneLayer),
  swipe: 0.5,
  labels: false,
  projection: "mercator",
};

const initial = readUrl(typeof window === "undefined" ? "" : window.location.search);

const mode = ref<Mode>(initial.mode);
const panes = ref<PaneLayer[]>(initial.panes.map(clonePaneLayer));

/**
 * Selections for panes that are not currently shown.
 *
 * Deliberately not in the URL: going 4 panes -> 2 -> 4 should restore what you had, but a
 * shared link should describe only what the recipient will actually see.
 */
const remembered = ref<PaneLayer[]>(DEFAULT_PANE_LAYERS.map(clonePaneLayer));

/** Divider position in swipe mode, as a fraction of deck width. */
const swipe = ref(initial.swipe);

/** Which layer blink mode is currently showing. Not persisted: it is a transient gesture. */
const blinkTopVisible = ref(true);

/** Global label overlay toggle. Global rather than per-pane, see useResolvedStyle. */
const labels = ref(initial.labels);

/** Flat map or globe, for every pane at once. Global for the same reason as the labels. */
const projection = ref<Projection>(initial.projection);

/**
 * Whether the satellite panes keep one Time between them: a Time chosen on any of them, by the
 * panel, ◀ ▶ or `,` and `.`, is shown on all of them. For this session only, like blink: a link
 * already carries every pane's Time, and the panes it opens on agree or do not by themselves.
 */
const timesSynced = ref(false);

/**
 * The moment the synced panes show, kept to the minute even when the last pane to change was a
 * daily one, so stepping VIIRS a day keeps GOES-East at its time of day rather than at midnight.
 * Undefined follows the latest.
 */
let syncedMoment: string | undefined;

// Hand the URL's camera to its owner. No pane exists yet, so this only establishes the group's
// authoritative camera, which every pane is then seeded from as it registers.
moveCamera(initial.camera);

function snapshot(): AppStateSnapshot {
  return { mode: mode.value, camera: camera.value, panes: panes.value, swipe: swipe.value, labels: labels.value, projection: projection.value };
}

/** Set while applying a popstate, so restoring history does not immediately rewrite it. */
let restoring = false;

/**
 * replaceState, never pushState. The camera changes on every frame of a drag, and one history
 * entry per frame would obliterate the back button. `sharePermalink` makes the single
 * deliberate pushState, so Back returns to the pre-share view.
 */
function writeUrl(): void {
  if (restoring || typeof window === "undefined") return;
  window.history.replaceState(null, "", encodeState(snapshot(), DEFAULT_PANE_LAYERS, addedLayers.value));
}

// Camera and divider writes are debounced because they arrive at frame rate, and Safari throws once
// a page has called replaceState 100 times in a few seconds. Everything else is a discrete user
// action and is written immediately so a shared link is never a step behind.
const writeUrlDebounced = useDebounceFn(writeUrl, 300);

// Asked here as well as in `writeUrl`, which runs once the guard is long gone.
watch([camera, swipe], () => {
  if (!restoring) void writeUrlDebounced();
});
// The added Layers too: renaming one a pane shows changes what the link must carry.
watch([mode, panes, labels, projection, addedLayers], writeUrl, { deep: true });

/**
 * Puts each pane's default in place of a Layer the catalogue no longer has — the hidden panes too,
 * which a mode change would otherwise bring back naming it. An Added Layer can go from under a pane
 * without this tab doing anything: removed in another tab, whose storage change reaches this one.
 */
function resetVanishedPanes(): void {
  const vanished = (pane: PaneLayer) => findLayer(pane.layerId) === undefined;
  const reset = (list: PaneLayer[]) => (list.some(vanished) ? list.map((pane, i) => (vanished(pane) ? defaultPane(i) : pane)) : list);
  panes.value = reset(panes.value);
  remembered.value = reset(remembered.value);
}

watch(addedLayers, resetVanishedPanes);

// A link that arrived with a legacy Time is rewritten at once, so copying it from the address
// bar shares the upgraded form.
if (typeof window !== "undefined") {
  const asWritten = decodeState(window.location.search, knownLayerIds(), DEFAULT_PANE_LAYERS, FALLBACK);
  if (asWritten.panes.some((p, i) => p.time !== initial.panes[i]?.time)) writeUrl();
}

/**
 * Applies a mode, and the invariants that come with it.
 *
 * Both writers go through here. `setMode` used to hold the blink rule on its own while
 * `applySnapshot` assigned `mode.value` directly, so navigating Back into a blink-mode URL landed on
 * whichever layer happened to be showing — the same transition producing two different results
 * depending on which writer performed it.
 */
function applyMode(next: Mode): void {
  mode.value = next;
  // Entering blink always starts on the top pane, so the first press is a change.
  if (next === "bl") blinkTopVisible.value = true;
}

/** What pane `index` shows when nothing has been chosen for it. */
function defaultPane(index: number): PaneLayer {
  return clonePaneLayer(DEFAULT_PANE_LAYERS[index % DEFAULT_PANE_LAYERS.length]!);
}

/** Grows or shrinks `panes` to match the mode, restoring previous choices where possible. */
function reconcilePanes(next: Mode): void {
  const wanted = paneCountFor(next);

  // Remember what is on screen before shrinking.
  panes.value.forEach((pane, i) => {
    remembered.value[i] = clonePaneLayer(pane);
  });

  const grown: PaneLayer[] = [];
  for (let i = 0; i < wanted; i += 1) {
    const existing = panes.value[i];
    const recalled = remembered.value[i];
    grown.push(clonePaneLayer(existing ?? recalled ?? defaultPane(i)));
  }
  panes.value = grown;
}

/**
 * Gives every satellite pane the same Time. A moment is shown on each at its own precision, so
 * GOES-East and Meteosat show the same instant and a daily Layer shows that day, and every one is
 * pinned, the pane it came from included: following the latest on one would let it drift away from
 * the rest. No moment means every pane follows the latest, each to its own newest picture, rather
 * than all being pinned to this minute's.
 *
 * Basemaps keep their own Time: see showsMoment.
 */
function showOnEveryPane(moment: string | undefined): void {
  panes.value.forEach((pane, index) => {
    const layer = findLayer(pane.layerId);
    if (!layer || !showsMoment(layer)) return;
    const time = moment === undefined ? undefined : timeAt(moment, layer.time.precision);
    if (moment !== undefined && time === undefined) return;
    if (pane.time === time) return;
    panes.value[index] = paneLayer(pane.layerId, time);
    remembered.value[index] = paneLayer(pane.layerId, time);
  });
}

/**
 * Applies a whole snapshot. Used for popstate, which must move the maps rather than merely record a
 * new camera — `useCamera` is the authority on where panes are.
 *
 * No reconciliation: `canonicalise` guarantees a snapshot carries exactly `paneCountFor(mode)`
 * panes, so the list is taken as given. It used to call `reconcilePanes` and then overwrite its
 * result on the next line, which meant the call was there for one side effect — updating
 * `remembered` — that is now done directly and unconditionally.
 */
function applySnapshot(next: AppStateSnapshot): void {
  applyMode(next.mode);
  panes.value = next.panes.map(clonePaneLayer);
  next.panes.forEach((pane, i) => (remembered.value[i] = clonePaneLayer(pane)));
  swipe.value = next.swipe;
  labels.value = next.labels;
  projection.value = next.projection;
  moveCamera(next.camera);
}

/**
 * Back and forward re-read the URL.
 *
 * `restoring` suppresses the write that the resulting state changes would otherwise trigger, which
 * would rewrite the entry we just navigated to. It is cleared after the watchers have flushed, not
 * synchronously: the watchers are pre-flush, so they run in a microtask, and a `finally` that
 * cleared the flag on the way out of this handler released it before it had suppressed anything.
 * The result was that every Back/Forward silently rewrote its own history entry — dropping any
 * query parameter the app does not own, and replacing an unrecognised Layer id with a default.
 */
function installHistoryListener(): void {
  if (typeof window === "undefined") return;
  // Registered at module scope for the app's whole lifetime, so plain addEventListener rather
  // than useEventListener, which expects an effect scope to dispose it.
  window.addEventListener("popstate", () => {
    restoring = true;
    // One still waiting belongs to the entry just left.
    writeUrlDebounced.cancel();
    try {
      applySnapshot(readUrl(window.location.search));
    } finally {
      void nextTick().then(() => (restoring = false));
    }
  });
}

export function useAppState() {
  return {
    mode: computed(() => mode.value),
    camera,
    panes,
    swipe,
    blinkTopVisible,
    labels,
    projection: computed(() => projection.value),
    installHistoryListener,

    setMode(next: Mode) {
      if (next === mode.value) return;
      reconcilePanes(next);
      applyMode(next);
      // A pane the deck grows back brings the Time it had when it was hidden.
      if (timesSynced.value) showOnEveryPane(syncedMoment);
    },

    setSwipe(position: number) {
      swipe.value = position;
    },

    /** Blink shows all-or-nothing of the top pane; hold a key, see the other layer. */
    setBlinkTopVisible(visible: boolean) {
      blinkTopVisible.value = visible;
    },

    toggleBlink() {
      blinkTopVisible.value = !blinkTopVisible.value;
    },

    /**
     * While the Times are synced, a new Time on a satellite pane moves every satellite pane, and a
     * satellite Layer put on a pane joins the others at their Time.
     */
    setPaneLayer(index: number, layer: PaneLayer) {
      if (index < 0 || index >= panes.value.length) return;
      const before = panes.value[index]!;
      panes.value[index] = clonePaneLayer(layer);
      remembered.value[index] = clonePaneLayer(layer);

      if (!timesSynced.value) return;
      const shown = findLayer(layer.layerId);
      if (!shown || !showsMoment(shown)) return;
      if (before.layerId === layer.layerId) {
        if (before.time === layer.time) return;
        syncedMoment = momentAfter(syncedMoment, layer.time, shown.time.precision);
      }
      showOnEveryPane(syncedMoment);
    },

    /** Shows one moment on every satellite pane, once. See showOnEveryPane. */
    showTimeOnEveryPane(moment: string | undefined) {
      if (timesSynced.value) syncedMoment = moment;
      showOnEveryPane(moment);
    },

    timesSynced: computed(() => timesSynced.value),

    /** Starts keeping every satellite pane at `moment`, the Time of the pane it was turned on from. */
    syncTimes(moment: string | undefined) {
      timesSynced.value = true;
      syncedMoment = moment;
      showOnEveryPane(moment);
    },

    /** Stops syncing. Every pane keeps the Time it shows. */
    unsyncTimes() {
      timesSynced.value = false;
    },

    /** Swaps two panes, which is the quickest way to re-read a swipe comparison. */
    swapPanes(a: number, b: number) {
      const first = panes.value[a];
      const second = panes.value[b];
      if (!first || !second) return;
      panes.value[a] = second;
      panes.value[b] = first;
    },

    /** Forgets an Added Layer, and every pane that showed it, hidden or not, shows its default. */
    removeAddedLayer(layerId: string) {
      removeLayer(layerId);
      resetVanishedPanes();
    },

    setLabels(enabled: boolean) {
      labels.value = enabled;
    },

    /** Switches every pane's projection. The camera stays where it is. */
    setProjection(next: Projection) {
      projection.value = next;
    },

    /** What the Globe button and `g` do: globe if flat, flat if globe. */
    toggleGlobe() {
      projection.value = projection.value === "globe" ? "mercator" : "globe";
    },

    /**
     * Goes to a Destination, wherever it came from — a curated preset, a searched place, or a
     * pasted coordinate. This moves the camera and touches nothing else: the layers on screen are
     * the comparison the user built, and taking that comparison somewhere else is the whole job of
     * the search bar. Bearing, pitch and roll reset so the arrival view is the one the zoom was
     * chosen for.
     */
    goTo(destination: Destination) {
      moveCamera({ center: destination.center, zoom: destination.zoom, bearing: 0, pitch: 0, roll: 0 });
    },

    /**
     * The one deliberate pushState in the app: it gives Back something to return to, and
     * flushes the debounced camera write so the copied link is current rather than 300 ms old.
     */
    sharePermalink(): string {
      const url = encodeState(snapshot(), DEFAULT_PANE_LAYERS, addedLayers.value);
      if (typeof window !== "undefined") {
        window.history.pushState(null, "", url);
        return window.location.href;
      }
      return url;
    },
  };
}
