<script setup lang="ts">
import { computed } from "vue";

import LayerIconLegend from "@/components/LayerIconLegend.vue";
import { useApiKeys } from "@/composables/useApiKeys";
import { useDialogs } from "@/composables/useDialogs";
import { layerStatuses } from "@/lib/layers/availability";
import { LAYERS } from "@/lib/layers/registry";

/**
 * The layer manager's two ways out, the API keys and the sources table, and the key to its icons.
 *
 * They belong to the catalogue, not to the app header: one is why some rows are greyed out, the
 * other is the long form of the licence marks. Each shell pins them where they stay
 * in view, which on a phone means the drawer's header, since its bottom edge is below the screen
 * until it is raised to full height.
 */

const { keys } = useApiKeys();
const { openKeys, openSources } = useDialogs();
const gatedCount = computed(() => layerStatuses(LAYERS, keys.value).filter((s) => !s.enabled).length);
</script>

<template>
  <!-- On the narrowest phones the drawer's title needs the room the second label takes. -->
  <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-key-round" @click="openKeys()">
    API keys<span v-if="gatedCount > 0" class="text-muted">{{ gatedCount }}<span class="sr-only"> layers need one</span></span>
  </UButton>
  <UButton
    size="xs"
    color="neutral"
    variant="ghost"
    icon="i-lucide-book-open"
    label="Sources &amp; licences"
    class="max-[22rem]:[&_[data-slot=label]]:sr-only"
    @click="openSources"
  />
  <LayerIconLegend />
</template>
