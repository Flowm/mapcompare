<script setup lang="ts">
import { computed, ref } from "vue";

import LayerDetail from "@/components/LayerDetail.vue";
import LayerDetailTooltip from "@/components/LayerDetailTooltip.vue";
import LayerMarks from "@/components/LayerMarks.vue";
import LayerTypeIcon from "@/components/LayerTypeIcon.vue";
import { useAppState } from "@/composables/useAppState";
import { useCatalogue } from "@/composables/useCatalogue";
import { isAddedLayer } from "@/lib/layers/added";
import { type LayerStatus, splitProvider } from "@/lib/layers/availability";

/**
 * One Layer in the manager's catalogue: a single line, so most of the catalogue is in view at once.
 *
 * An icon says its type, and on the right only what is unusual is marked: a licence that is not
 * open, a key it still needs. LayerDetail puts words to them, on hover or unfolded by the arrow.
 *
 * Only the arrow unfolds a row. Choosing a Layer once did too, and every choice then moved the rows
 * below it, just as the next one was being aimed at.
 */
const props = defineProps<{
  entry: LayerStatus;
  /** Whether the pane the manager acts on shows this Layer. */
  current: boolean;
  /** The panes that show this Layer, counted from zero. */
  usedBy?: readonly number[];
  /** Under its Provider's own header, where the name need not start with it again. */
  underProvider: boolean;
}>();
defineEmits<{ choose: [] }>();

const { removeAddedLayer } = useAppState();
const { isSaved, saveLayer } = useCatalogue();

const expanded = ref(false);

const layer = computed(() => props.entry.layer);
const name = computed(() => (props.underProvider ? splitProvider(layer.value) : { provider: "", rest: layer.value.label }));

/** The badges are digits to the eye; a screen reader hears what they mean. */
const spokenPanes = computed(() => (props.usedBy ? `, on pane ${props.usedBy.map((i) => i + 1).join(" and ")}` : ""));
</script>

<template>
  <div class="hover:bg-elevated" :class="current ? 'bg-primary/10' : ''">
    <div class="flex items-start">
      <!-- To the left, over the map, so it never covers the rows below the one it explains. -->
      <LayerDetailTooltip :entry="entry" :disabled="expanded" :content="{ side: 'left', align: 'start' }">
        <button type="button" class="min-w-0 flex-1 py-1 pr-1 pl-2.5 text-left pointer-coarse:py-2.5" :aria-current="current ? 'true' : undefined" @click="$emit('choose')">
          <span class="flex min-h-5 items-center gap-2">
            <LayerTypeIcon :layer="layer" />
            <span class="min-w-0 flex-1 truncate text-xs" :class="entry.enabled ? 'text-highlighted' : 'text-muted'"
              ><span v-if="name.provider" class="sr-only">{{ name.provider }} </span>{{ name.rest }}</span
            >
            <span v-if="spokenPanes" class="sr-only">{{ spokenPanes }}</span>
            <UBadge v-for="pane in usedBy" :key="pane" size="sm" :label="String(pane + 1)" class="shrink-0 font-mono" aria-hidden="true" />
            <LayerMarks :entry="entry" />
          </span>
          <span v-if="isAddedLayer(layer) && !isSaved(layer.id)" class="text-primary mt-0.5 block pl-5.5 text-[10px] leading-snug"
            >From a link, for this session only. Keep it to save it.</span
          >
        </button>
      </LayerDetailTooltip>

      <!-- Siblings, not children: a button inside the row's button is invalid and unreachable by keyboard. -->
      <div v-if="isAddedLayer(layer)" class="flex shrink-0 gap-0.5 py-0.5 pointer-coarse:py-2">
        <UTooltip v-if="!isSaved(layer.id)" text="Keep this layer in this browser">
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-bookmark-plus" :aria-label="`Keep ${layer.label}`" @click="saveLayer(layer)" />
        </UTooltip>
        <UTooltip text="Remove this layer. A link that shows it can still bring it back, for that session.">
          <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-trash-2" :aria-label="`Remove ${layer.label}`" @click="removeAddedLayer(layer.id)" />
        </UTooltip>
      </div>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-chevron-down"
        class="text-dimmed hover:text-default mt-0.5 mr-1 shrink-0 p-1 pointer-coarse:mt-0 pointer-coarse:p-3"
        :ui="{ leadingIcon: ['size-3.5 transition-transform', expanded && 'rotate-180'] }"
        :aria-label="`Details of ${layer.label}`"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      />
    </div>

    <!-- Outside the button, or its name would be the whole description. In line with the label. -->
    <LayerDetail v-if="expanded" :entry="entry" class="pr-2.5 pb-1.5 pl-8" />
  </div>
</template>
