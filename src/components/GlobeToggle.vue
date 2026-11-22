<script setup lang="ts">
import { pressed } from "@/components/pressed";
import { useAppState } from "@/composables/useAppState";
import { GLOBE_KEY } from "@/composables/useKeyboardShortcuts";

const { projection, toggleGlobe } = useAppState();
</script>

<template>
  <UTooltip text="3D globe instead of a flat map" :kbds="[GLOBE_KEY]">
    <UButton icon="i-lucide-globe" label="Globe" size="sm" v-bind="pressed(projection === 'globe')" @click="toggleGlobe" />
  </UTooltip>
</template>
