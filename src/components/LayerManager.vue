<script setup lang="ts">
import { onMounted, ref, watch } from "vue";

import LayerManagerActions from "@/components/LayerManagerActions.vue";
import LayerManagerBody from "@/components/LayerManagerBody.vue";
import { useLayerPanel } from "@/composables/useLayerPanel";
import { useViewport } from "@/composables/useViewport";

/**
 * Where the layer manager lives: a side column on desktop, a bottom drawer on a phone.
 *
 * The column pushes the map narrower rather than covering it, so a comparison never hides under
 * the catalogue. A phone has no width to give, so there the drawer opens a little over half height,
 * keeping the map in view while layers are tried; drag it up for the whole catalogue.
 */

const { managerOpen, closeManager } = useLayerPanel();
const { isCompact } = useViewport();

/**
 * How far up the drawer sits: a little over half, then full. The first leaves room for the panes,
 * the search and a few layers, with the pane being changed still in view above. These are shares of
 * a full screen and the drawer is 95% of one, so it shows 5% less than they say: 57% at first.
 *
 * Which one it is at has to be bound, not left to the drawer. It opens at the first either way, but
 * unbound it does not know that until it has moved once, and takes the first tap inside it for a
 * drag that ended at the top: choosing a layer then covered the map it was chosen for.
 */
const SNAP_POINTS = [0.62, 1];
const snapPoint = ref<number | string | null>(SNAP_POINTS[0]!);
// The drawer goes back to the first by itself, but only half a second after closing: opened again
// sooner, it came up full and then dropped.
watch(managerOpen, (open) => {
  if (open) snapPoint.value = SNAP_POINTS[0]!;
});

/**
 * The column is open from the start on desktop, and its catalogue is most of what the app mounts.
 * Mounted along with the maps it held them up twice: as script, and again in the layout MapLibre
 * forces to size its canvas. So on startup it waits for the first paint, which has the maps
 * mounted but not yet drawn; the column's width is fixed, so nothing moves when it fills in.
 */
const painted = ref(false);
onMounted(() => requestAnimationFrame(() => setTimeout(() => (painted.value = true))));
</script>

<template>
  <UDrawer
    v-if="isCompact"
    v-model:open="managerOpen"
    title="Layers"
    v-model:active-snap-point="snapPoint"
    :snap-points="SNAP_POINTS"
    :ui="{ content: 'h-[95dvh]', handle: 'mt-2.5', container: 'gap-1 pt-2', body: 'flex min-h-0 flex-col p-0 sm:p-0' }"
  >
    <!-- In the header, not a footer: below full height the drawer's bottom edge is below the screen. -->
    <template #actions>
      <LayerManagerActions />
    </template>
    <template #body>
      <LayerManagerBody :footer="false" />
    </template>
  </UDrawer>

  <aside v-else-if="managerOpen" class="border-default bg-ink-950 flex w-[18rem] shrink-0 flex-col border-l pb-[env(safe-area-inset-bottom)]" aria-label="Layer manager">
    <div class="border-default flex shrink-0 items-center gap-1 border-b px-2.5 py-1">
      <h2 class="text-toned flex-1 text-xs font-medium">Layers</h2>
      <UTooltip text="Hide the layer manager">
        <UButton icon="i-lucide-x" size="xs" color="neutral" variant="ghost" aria-label="Hide the layer manager" @click="closeManager" />
      </UTooltip>
    </div>
    <LayerManagerBody v-if="painted" />
  </aside>
</template>
