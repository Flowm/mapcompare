<script setup lang="ts">
import { onMounted, ref } from "vue";

import LayerManagerActions from "@/components/LayerManagerActions.vue";
import LayerManagerBody from "@/components/LayerManagerBody.vue";
import { useLayerPanel } from "@/composables/useLayerPanel";
import { useViewport } from "@/composables/useViewport";

/**
 * Where the layer manager lives: a side column on desktop, a bottom drawer on a phone.
 *
 * The column pushes the map narrower rather than covering it, so a comparison never hides under
 * the catalogue. A phone has no width to give, so there the drawer opens at half height first,
 * keeping the map in view while layers are tried; drag it up for the whole catalogue.
 */

const { managerOpen, closeManager } = useLayerPanel();
const { isCompact } = useViewport();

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
  <UDrawer v-if="isCompact" v-model:open="managerOpen" title="Layers" :snap-points="[0.55, 1]" :ui="{ content: 'h-[95dvh]', body: 'flex min-h-0 flex-col p-0 sm:p-0' }">
    <!-- In the header, not a footer: at half height the drawer's bottom edge is below the screen. -->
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
