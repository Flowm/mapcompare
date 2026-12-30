<script setup lang="ts">
import { computed } from "vue";

import { KEY_ICON, type LayerStatus } from "@/lib/layers/availability";
import { licenceClasses, licenceInfo } from "@/lib/layers/licence";

/**
 * What stands between you and a Layer, as icons: a licence that is not open, a key it still needs.
 * Nothing is drawn for an open Layer that works, so the marks stand out. A screen reader hears the
 * licence either way.
 */
const props = defineProps<{ entry: LayerStatus }>();

const layer = computed(() => props.entry.layer);
const licence = computed(() => licenceInfo(layer.value.licence.tier));
const isOpen = computed(() => layer.value.licence.tier === "open");
</script>

<template>
  <span v-if="isOpen && entry.enabled" class="sr-only">, {{ licence.title }}</span>
  <span v-else class="inline-flex shrink-0 items-center gap-2">
    <UIcon v-if="!isOpen" :name="licence.icon" class="size-3.5" :class="licenceClasses(layer).text" />
    <span class="sr-only">, {{ licence.title }}</span>
    <template v-if="!entry.enabled">
      <UIcon :name="KEY_ICON" class="text-muted size-3.5" />
      <span class="sr-only">, needs an API key</span>
    </template>
  </span>
</template>
