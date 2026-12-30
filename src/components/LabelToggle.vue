<script setup lang="ts">
import { pressed } from "@/components/pressed";
import { useAppState } from "@/composables/useAppState";

const { labels, setLabels } = useAppState();
</script>

<template>
  <UTooltip text="Labels, borders and coastlines from OpenFreeMap, over imagery. Maps keep their own.">
    <UButton icon="i-lucide-tags" label="Labels" size="sm" v-bind="pressed(labels)" @click="setLabels(!labels)" />
  </UTooltip>
</template>
