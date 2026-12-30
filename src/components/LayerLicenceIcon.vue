<script setup lang="ts">
import { computed } from "vue";

import { licenceClasses, licenceInfo } from "@/lib/layers/licence";
import type { Layer } from "@/lib/layers/types";

/**
 * A Layer's licence as an icon, unless it is open: only what restricts you is marked, so the marks
 * stand out. A screen reader hears the licence either way.
 */
const props = defineProps<{ layer: Layer }>();

const licence = computed(() => licenceInfo(props.layer.licence.tier));
</script>

<template>
  <span v-if="layer.licence.tier === 'open'" class="sr-only">, {{ licence.title }}</span>
  <span v-else class="inline-flex shrink-0" :class="licenceClasses(layer).text">
    <UIcon :name="licence.icon" class="size-3.5" />
    <span class="sr-only">, {{ licence.title }}</span>
  </span>
</template>
