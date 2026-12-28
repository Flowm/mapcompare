<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { ref } from "vue";

import { LocationSearchDialog } from "@/components/lazy";
import { isForeignKey } from "@/composables/useKeyboardShortcuts";
import { useViewport } from "@/composables/useViewport";

/**
 * What opens the place search: a button that still looks like a field on desktop, and `/`. The
 * search itself is LocationSearchDialog, which is only loaded once the app has settled.
 */

const { isCompact } = useViewport();

const open = ref(false);

useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key !== "/" || isForeignKey(event)) return;
  // Otherwise the slash lands in the field it just focused.
  event.preventDefault();
  open.value = true;
});
</script>

<template>
  <UButton v-if="isCompact" icon="i-lucide-search" size="sm" color="neutral" variant="ghost" aria-label="Search a place or paste coordinates" @click="open = true" />
  <UButton
    v-else
    icon="i-lucide-search"
    size="sm"
    color="neutral"
    variant="outline"
    class="text-dimmed w-40 justify-start font-normal lg:w-56 xl:w-80"
    aria-label="Search a place or paste coordinates"
    @click="open = true"
  >
    <span class="truncate">Search a place or coordinates</span>
    <!-- The only advertisement the shortcut gets; without it nobody discovers `/`. -->
    <template #trailing><UKbd value="/" class="ml-auto" /></template>
  </UButton>

  <LocationSearchDialog v-model:open="open" />
</template>
