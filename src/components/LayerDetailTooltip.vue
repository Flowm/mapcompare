<script setup lang="ts">
import LayerDetail from "@/components/LayerDetail.vue";
import type { LayerStatus } from "@/lib/layers/availability";

/**
 * A LayerDetail beside whatever names the Layer, on hover. An extra for a mouse, never the only way
 * to read it: a finger gets the chosen row unfolded, the icon legend, and the API keys dialog for a
 * Layer that cannot be chosen yet.
 *
 * The theme's tooltip is one line high and cuts off the rest, so this one is a small card.
 */
defineProps<{ entry: LayerStatus | undefined; disabled?: boolean }>();
</script>

<template>
  <UTooltip :disabled="disabled || !entry" disable-hoverable-content :ui="{ content: 'block h-auto max-w-64 px-3 py-2' }">
    <slot />
    <template v-if="entry" #content><LayerDetail :entry="entry" /></template>
  </UTooltip>
</template>
