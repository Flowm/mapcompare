<script setup lang="ts">
import { type LayerStatus, CADENCE_LABELS, CATEGORY_ICONS, CATEGORY_NAMES, KEY_ICON, providerLabel } from "@/lib/layers/availability";
import { licenceClasses, licenceInfo } from "@/lib/layers/licence";
import { cadenceOf } from "@/lib/layers/time";

/**
 * What a catalogue row leaves out: the note, and each of the row's icons beside the words it stands
 * for. Shown under the chosen row, and beside any other row on hover, so an icon is explained
 * wherever it is met.
 */
defineProps<{ entry: LayerStatus }>();
</script>

<template>
  <span class="block text-[11px] leading-snug">
    <span class="text-toned block">{{ entry.layer.note }}</span>
    <span class="text-muted mt-1 flex items-start gap-1.5">
      <UIcon :name="CATEGORY_ICONS[entry.layer.category]" class="mt-px size-3 shrink-0" />
      <span
        >{{ CATEGORY_NAMES[entry.layer.category] }} · {{ providerLabel(entry.layer)
        }}<template v-if="cadenceOf(entry.layer.time) !== 'static'"> · {{ CADENCE_LABELS[cadenceOf(entry.layer.time)] }}</template></span
      >
    </span>
    <span class="mt-0.5 flex items-start gap-1.5" :class="licenceClasses(entry.layer).text">
      <UIcon :name="licenceInfo(entry.layer.licence.tier).icon" class="mt-px size-3 shrink-0" />{{ licenceInfo(entry.layer.licence.tier).title }}
    </span>
    <span v-if="entry.disabled" class="text-muted mt-0.5 flex items-start gap-1.5"><UIcon :name="KEY_ICON" class="mt-px size-3 shrink-0" />{{ entry.disabled.message }}</span>
  </span>
</template>
