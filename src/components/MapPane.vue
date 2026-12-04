<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { Map as MapLibreMap } from "maplibre-gl";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";

import PaneAttribution from "@/components/PaneAttribution.vue";
import PaneStatus from "@/components/PaneStatus.vue";
import { useAppState } from "@/composables/useAppState";
import { useCamera } from "@/composables/useCamera";
import { findLayer } from "@/composables/useCatalogue";
import { useDialogs } from "@/composables/useDialogs";
import { useDisplaySettings } from "@/composables/useDisplaySettings";
import { usePaneTiles } from "@/composables/usePaneTiles";
import { type ResolvedStyle, useResolvedStyle } from "@/composables/useResolvedStyle";
import { ZOOM_LIMITS } from "@/lib/camera";
import { createStyleApplier } from "@/lib/layers/styleApplier";
import type { PaneLayer } from "@/lib/layers/types";
import { applyProjection } from "@/lib/projection";

const props = defineProps<{
  layer: PaneLayer;
  /**
   * Which side of the pane its chrome sits on.
   *
   * Load-bearing in swipe mode: the top pane is masked with clip-path, so anything placed on the
   * hidden side is clipped away — including its attribution, which would strip a required legal
   * credit rather than merely look untidy.
   */
  side?: "left" | "right";
  /** How wide the chrome may grow before it would run under the other pane (see `chromeMaxWidth`). */
  chromeMaxWidth?: string;
}>();

const container = ref<HTMLDivElement>();
const map = shallowRef<MapLibreMap>();

const { camera, projection } = useAppState();
const { registerPane } = useCamera();
const { allowRotate } = useDisplaySettings();
const { openKeys } = useDialogs();

const layerRef = computed(() => props.layer);
const { resolved } = useResolvedStyle(layerRef);
const layerDef = computed(() => findLayer(props.layer.layerId));
const { failed, reset: resetFailed } = usePaneTiles(map);

type Ready = Extract<ResolvedStyle, { state: "ready" }>;

/**
 * The resolution the map is actually drawing. It trails `resolved` while a new Time loads behind
 * the picture on screen (see `createStyleApplier`), and the chip and the credit must describe the
 * picture, not the request.
 */
const shown = shallowRef<Ready>();
/** A new Time is loading behind the one on screen. */
const swapping = ref(false);

/** Only while the pane is ready: a pane blocked on a key or an error shows no Time and no credit. */
const onScreen = computed(() => (resolved.value.state === "ready" ? shown.value : undefined));

/**
 * The credit for what is actually applied. Decided by `useResolvedStyle` rather than re-derived
 * here, because only that module knows which Layers ended up on screen — a pane's own Layer
 * plus the label overlay, whose credit is nowhere in the style document to be read back.
 */
const appliedCredit = computed(() => onScreen.value?.credit);

/** One owner for which side the chrome sits on, since both the container and the credit need it. */
const chromeSide = computed(() => (props.side === "left" ? "left" : "right"));

/**
 * The Time actually shown, for the same reason: the Time chip has to describe what is on screen.
 * `layer.time` is only the *request* — usually absent, since a URL that pins no Time means
 * "latest" — so deriving the chip from it could never name the picture being compared.
 */
const appliedTime = computed(() => onScreen.value?.time);
const ended = computed(() => onScreen.value?.ended);

let unregister: (() => void) | undefined;
let applier: ReturnType<typeof createStyleApplier<Ready>> | undefined;

onMounted(() => {
  if (!container.value) return;

  const instance = new MapLibreMap({
    container: container.value,
    // An empty style to begin with; the real one is applied by the watcher below once
    // resolved. Keeps pane creation independent of network latency.
    style: { version: 8, sources: {}, layers: [] },
    center: camera.value.center,
    zoom: camera.value.zoom,
    bearing: camera.value.bearing,
    pitch: camera.value.pitch,

    // We render our own attribution. MapLibre's control lives inside the map container, so in
    // swipe mode the top pane's clip-path would clip its credit away — a licensing problem,
    // not a cosmetic one.
    attributionControl: false,

    // Every pane gets identical limits, taken from the module that owns the range so they cannot
    // drift from what `moveCamera` clamps to. Never derive these from the Layer's native zoom
    // range: a pane that clamps differently reports a different zoom back to the sync group
    // and the panes fight each other. Zoom disparity is a UI concern, not a camera one.
    minZoom: ZOOM_LIMITS.min,
    maxZoom: ZOOM_LIMITS.max,

    // The sync group propagates exact zooms through jumpTo, which applies zoom snapping when
    // it is enabled. Snapping would quantise the pushed value and desync the panes, so it is
    // pinned off rather than left to the default.
    zoomSnap: 0,

    // No cross-fades anywhere: they blend two states while the user is comparing.
    fadeDuration: 0,

    // Pitch is close to useless for orthoimagery and invites confusing desync reports.
    dragRotate: allowRotate.value,
    pitchWithRotate: allowRotate.value,
    touchPitch: allowRotate.value,

    // MapLibre must never own the URL: the app writes its own, richer state there.
    hash: false,

    canvasContextAttributes: { antialias: false },
    refreshExpiredTiles: true,
  });

  applier = createStyleApplier<Ready>(instance, {
    onShown: (state) => (shown.value = state),
    onPending: (pending) => (swapping.value = pending),
    // The refusals counted so far were for the picture being replaced.
    onReplace: resetFailed,
  });
  map.value = instance;
  // Declared plainly rather than cast. MapLibre's Map satisfies SyncableMap structurally, so a
  // future maplibre release that changes `jumpTo` or `on`'s shape is a compile error here — which
  // is the whole point of the seam. `as unknown as` silenced exactly that.
  unregister = registerPane(instance);
});

onBeforeUnmount(() => {
  // Order matters. Leaving the sync group first means a `move` fired during remove() cannot
  // reach a broadcast that touches a half-destroyed map.
  unregister?.();
  unregister = undefined;
  applier?.dispose();
  applier = undefined;
  map.value?.remove();
  map.value = undefined;
});

// The projection is applied here rather than in `useResolvedStyle`: it adds no source and no credit, so
// toggling it needs no re-resolution, and MapLibre's style diff turns the toggle into a single
// `setProjection` on the live map. A Time step is double-buffered rather than diffed; see
// `createStyleApplier`.
watch(
  [map, resolved, projection],
  () => {
    const instance = map.value;
    const state = resolved.value;
    if (!instance || !applier || state.state !== "ready") return;
    applier.apply(applyProjection(state.style, projection.value), state);
  },
  { immediate: true },
);

watch(allowRotate, (enabled) => {
  const instance = map.value;
  if (!instance) return;
  if (enabled) {
    instance.dragRotate.enable();
    instance.touchPitch.enable();
  } else {
    instance.dragRotate.disable();
    instance.touchPitch.disable();
    // Roll included: `CameraState` carries it and `clampCamera` normalises it, so a pane left
    // rolled would stay rolled once the handlers that could undo it are gone.
    if (instance.getBearing() !== 0 || instance.getPitch() !== 0 || instance.getRoll() !== 0) instance.jumpTo({ bearing: 0, pitch: 0, roll: 0 });
  }
});

// Mode switches change pane geometry. MapLibre preserves the centre across a resize, so every
// pane resizes identically and the group stays in sync.
useResizeObserver(container, () => map.value?.resize());
</script>

<template>
  <div class="bg-ink-900 relative h-full w-full overflow-hidden">
    <!-- h-full rather than `absolute inset-0`: maplibre sets `position: relative` on this
         element itself, which would defeat inset-based sizing. -->
    <div ref="container" class="h-full w-full" />

    <!-- Chips and credit share the bottom corner on `side`, beneath the picker MapDeck places at
         the top of the same side. Keeping them together on one side is what guarantees they stay
         inside the visible region when the top pane is clipped. -->
    <div
      class="pointer-events-none absolute bottom-1 z-10 flex flex-col gap-1"
      :class="chromeSide === 'left' ? 'left-1 items-start' : 'right-1 items-end'"
      :style="{ maxWidth: chromeMaxWidth ?? '100%' }"
    >
      <div v-if="layerDef" class="pointer-events-auto">
        <PaneStatus :layer="layerDef" :time="appliedTime" :ended="ended" :failed-tiles="failed" :loading="swapping" />
      </div>
      <!-- Only ever the credit for imagery actually on screen: `credit` rides the `ready` state, so
           a pane blocked on a missing key or a failed style shows no vendor mark. -->
      <PaneAttribution :credit="appliedCredit" :side="chromeSide" />
    </div>

    <!-- Blocking states. Overzoom is deliberately NOT one of them: MapLibre upsamples rather
         than blanking, which is correct behaviour, and the pane badge explains it. -->
    <div v-if="resolved.state === 'missing-key'" class="bg-ink-950/85 absolute inset-0 grid place-items-center p-6 text-center">
      <div class="max-w-xs">
        <p class="text-ink-50 text-sm font-medium">{{ resolved.layerLabel }} needs an API key</p>
        <p class="text-muted mt-2 text-xs leading-relaxed">
          Paste one to see it here. Keys stay in this browser. A site build can also set <code class="text-default font-mono">{{ resolved.key }}</code
          >.
        </p>
        <UButton size="sm" icon="i-lucide-key-round" label="Add a key" class="mt-3" @click="openKeys(resolved.key)" />
        <a v-if="layerDef?.keyUrl" :href="layerDef.keyUrl" target="_blank" rel="noreferrer noopener" class="text-primary mt-2 block text-xs hover:underline">
          Get a key<span v-if="layerDef.freeTier"> — {{ layerDef.freeTier }}</span> ↗
        </a>
      </div>
    </div>

    <div v-else-if="resolved.state === 'error'" class="bg-ink-950/85 absolute inset-0 grid place-items-center p-6 text-center">
      <div class="max-w-xs">
        <p class="text-ink-50 text-sm font-medium">Could not load this layer</p>
        <p class="text-muted mt-2 font-mono text-xs leading-relaxed break-words">{{ resolved.message }}</p>
      </div>
    </div>

    <div v-else-if="resolved.state === 'unknown-layer'" class="bg-ink-950/85 absolute inset-0 grid place-items-center p-6 text-center">
      <p class="text-muted max-w-xs text-sm">
        Unknown layer <code class="text-default font-mono">{{ resolved.layerId }}</code>
      </p>
    </div>
  </div>
</template>
