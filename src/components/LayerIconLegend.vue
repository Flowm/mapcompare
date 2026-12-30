<script setup lang="ts">
import { CATEGORY_INFO, KEY_ICON } from "@/lib/layers/availability";
import { LICENCE_TIERS } from "@/lib/layers/licence";
import { SEVERITY_CLASSES } from "@/lib/severity";

/**
 * What every icon in the catalogue means, in one place. A popover, not a tooltip: a row explains its
 * own icons on hover, but a finger cannot hover, and tapping a row chooses it.
 */
/** Open is left out: the rows do not mark it, which the legend says instead. */
const licences = Object.entries(LICENCE_TIERS)
  .filter(([tier]) => tier !== "open")
  .map(([, tier]) => ({ icon: tier.icon, name: tier.title, text: SEVERITY_CLASSES[tier.severity].text }));
</script>

<template>
  <UPopover :content="{ side: 'top', align: 'end', collisionPadding: 8 }">
    <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-circle-help" aria-label="What the icons mean" title="What the icons mean" />

    <template #content>
      <div class="text-default w-64 space-y-2.5 p-3 text-xs leading-snug">
        <section>
          <h3 class="text-muted mb-1 text-[10px] font-semibold tracking-wide uppercase">Type</h3>
          <ul class="space-y-1">
            <li v-for="type in CATEGORY_INFO" :key="type.name" class="flex gap-2">
              <UIcon :name="type.icon" class="text-muted mt-px size-3.5 shrink-0" />
              <span>{{ type.name }} <span class="text-muted block text-[11px]">{{ type.hint }}</span></span>
            </li>
          </ul>
        </section>
        <section>
          <h3 class="text-muted mb-1 text-[10px] font-semibold tracking-wide uppercase">Licence</h3>
          <ul class="space-y-1">
            <li v-for="licence in licences" :key="licence.name" class="flex items-center gap-2">
              <UIcon :name="licence.icon" class="size-3.5 shrink-0" :class="licence.text" />{{ licence.name }}
            </li>
            <li class="flex items-center gap-2"><span class="text-dimmed w-3.5 shrink-0 text-center" aria-hidden="true">–</span>No icon: open, free to reuse with credit</li>
          </ul>
        </section>
        <section>
          <h3 class="text-muted mb-1 text-[10px] font-semibold tracking-wide uppercase">Access</h3>
          <p class="flex items-center gap-2"><UIcon :name="KEY_ICON" class="text-muted size-3.5 shrink-0" />Needs an API key, added under API keys</p>
        </section>
      </div>
    </template>
  </UPopover>
</template>
