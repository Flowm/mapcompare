<script setup lang="ts">
import { CATEGORY_INFO } from "@/lib/layers/availability";
import type { Layer } from "@/lib/layers/types";

/** A Layer's Category as an icon, and in words for a screen reader. */
defineProps<{ layer: Layer }>();
</script>

<template>
  <span class="text-muted inline-flex shrink-0">
    <UIcon :name="CATEGORY_INFO[layer.category].icon" class="size-3.5" />
    <span class="sr-only">{{ CATEGORY_INFO[layer.category].name }}: </span>
  </span>
</template>
