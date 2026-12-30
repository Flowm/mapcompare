<script setup lang="ts">
import { CATEGORY_ICONS, CATEGORY_NAMES } from "@/lib/layers/availability";
import type { Layer } from "@/lib/layers/types";

/** A Layer's Category as an icon, and in words for a screen reader. */
defineProps<{ layer: Layer }>();
</script>

<template>
  <span class="text-muted inline-flex shrink-0">
    <UIcon :name="CATEGORY_ICONS[layer.category]" class="size-3.5" />
    <span class="sr-only">{{ CATEGORY_NAMES[layer.category] }}: </span>
  </span>
</template>
