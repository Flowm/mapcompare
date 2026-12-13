<script setup lang="ts">
import { CalendarDate, type DateValue } from "@internationalized/date";
import { computed, ref } from "vue";

import { pressed } from "@/components/pressed";
import { useAppState } from "@/composables/useAppState";
import { findLayer } from "@/composables/useCatalogue";
import { useClock } from "@/composables/useClock";
import {
  atSlot,
  DAY,
  dayOf,
  earliestTime,
  formatTime,
  hasTimeOnDay,
  HOUR,
  humanTime,
  latestTime,
  listTimes,
  parseTime,
  type ResolvedTime,
  showsMoment,
  slotOf,
  timeAgo,
  timeAtOrBefore,
  timeAfter,
  type TimeDomain,
  timeShiftedBy,
  timesOnDay,
} from "@/lib/layers/time";
import type { Layer } from "@/lib/layers/types";

/**
 * Everything for choosing a Time, behind the pane's one time button. Shaped by what the Times are:
 *
 *   - vintages and snapshots: the whole list, each with its age, because there are a handful
 *   - daily series: a calendar that greys out the days the satellite or service skipped
 *   - sub-daily series: the calendar, then the hours of that day and the frames in the hour, so a
 *     missing frame is a disabled button rather than a silent jump to an earlier one
 *
 * On a phone the day is the phone's own date picker (`native`), which is the better one there.
 * It cannot grey out a skipped day, so choosing one moves to the nearest earlier day that has
 * pictures and says so.
 */

const props = defineProps<{ layer: Layer; domain: TimeDomain; resolved: ResolvedTime; following: boolean; native?: boolean }>();
const emit = defineEmits<{ update: [time: string | undefined]; done: [] }>();

const { now } = useClock();
const { panes, showTimeOnEveryPane, timesSynced, syncTimes, unsyncTimes } = useAppState();
/** TimeControl only opens the panel for a Layer with Times. */
const spec = computed(() => props.layer.time!);

const shape = computed(() => (spec.value.values ? "list" : props.domain.precision === "minute" ? "slots" : "date"));
const current = computed(() => parseTime(props.resolved.time));
const latest = computed(() => latestTime(props.domain));
const latestLabel = computed(() => (latest.value === undefined ? "" : formatTime(latest.value, props.domain.precision)));

function ago(time: string): string {
  const ms = parseTime(time);
  return ms === undefined ? "" : timeAgo(ms, now.value);
}

/** Sets the Time and leaves the panel open, to step on from there. */
function choose(time: string | undefined) {
  emit("update", time);
}

/** Sets the Time and closes the panel: a list entry or a day is a final answer. */
function chooseAndClose(time: string | undefined) {
  emit("update", time);
  emit("done");
}

/**
 * Following or fixed, said by one chip beside the Time it describes, which is also the action that
 * changes it. Fixed on an older picture is the one state worth colour: it says a newer one exists
 * and goes to it.
 */
const isNewest = computed(() => current.value !== undefined && current.value === latest.value);
const followChip = computed(() => {
  if (props.following) {
    return {
      label: "Latest",
      icon: undefined,
      color: "primary" as const,
      variant: "soft" as const,
      time: props.resolved.time,
      tip: "Following the latest: updates as new pictures arrive, and a shared link shows whatever is newest. Click to keep this picture.",
    };
  }
  if (isNewest.value) {
    return {
      label: "Fixed",
      icon: "i-lucide-pin",
      color: "neutral" as const,
      variant: "outline" as const,
      time: undefined,
      tip: "Fixed on the newest picture: a shared link keeps showing it. Click to follow the latest.",
    };
  }
  return {
    label: "Go to latest",
    icon: "i-lucide-skip-forward",
    color: "primary" as const,
    variant: "solid" as const,
    time: undefined,
    tip: `Fixed. Newest is ${humanTime(latestLabel.value)} (${ago(latestLabel.value)}). Click to follow the latest.`,
  };
});

// ------------------------------------------------------------------------------ list

/** Newest first: the recent end is where people look. */
const options = computed(() => (shape.value === "list" ? (listTimes(props.domain) ?? []).toReversed() : []));

// ------------------------------------------------------------------------------ day

function toCalendar(day: string): CalendarDate {
  const [y, m, d] = day.split("-").map(Number);
  return new CalendarDate(y!, m!, d!);
}

const day = computed(() => dayOf(props.resolved.time));
const bounds = computed(() => {
  const first = earliestTime(props.domain);
  return { min: first === undefined ? undefined : formatTime(first, "day"), max: latest.value === undefined ? undefined : formatTime(latest.value, "day") };
});
const calendarValue = computed(() => toCalendar(day.value));
const calendarMin = computed(() => (bounds.value.min ? toCalendar(bounds.value.min) : undefined));
const calendarMax = computed(() => (bounds.value.max ? toCalendar(bounds.value.max) : undefined));

function isSkipped(date: DateValue): boolean {
  const ms = parseTime(date.toString());
  return ms === undefined || !hasTimeOnDay(props.domain, ms);
}

/** A day asked for that had no pictures, and the day shown instead, said while that day is on screen. */
const skipped = ref<{ asked: string; shown: string; at: number }>();

/**
 * A sub-daily day keeps its time of day, or the frame nearest it, so stepping dates compares like
 * with like. A day without pictures, which only the phone's date picker can offer, becomes the
 * nearest earlier day that has some, the same rule a link to a missing Time follows.
 */
function pickDay(value: string) {
  const ms = parseTime(value);
  if (ms === undefined) return;
  if (shape.value !== "slots") {
    chooseAndClose(value);
    return;
  }
  let target = value;
  if (!hasTimeOnDay(props.domain, ms)) {
    const fallback = timeAtOrBefore(props.domain, ms) ?? timeAfter(props.domain, ms);
    if (fallback === undefined) return;
    target = formatTime(fallback, "day");
  }
  skipped.value = target === value ? undefined : { asked: value, shown: target, at: Date.now() };
  const frames = timesOnDay(props.domain, parseTime(target)!);
  const wanted = parseTime(atSlot(target, slotOf(props.resolved.time) ?? "12:00"))!;
  const nearest = frames.reduce((best, f) => (Math.abs(parseTime(f)! - wanted) < Math.abs(parseTime(best)! - wanted) ? f : best));
  choose(nearest);
}

function onCalendar(value: unknown) {
  if (value && typeof value === "object" && "toString" in value) pickDay(String(value));
}

function onNative(value: string | number | null | undefined) {
  if (typeof value === "string" && value !== "") pickDay(value);
}

// ------------------------------------------------------------------------------ slots

/** The frames of the shown day, by hour. */
const frames = computed(() => (shape.value === "slots" && current.value !== undefined ? timesOnDay(props.domain, current.value) : []));
const byHour = computed(() => {
  const hours = new Map<string, string[]>();
  for (const f of frames.value) {
    const hour = slotOf(f)!.slice(0, 2);
    hours.set(hour, [...(hours.get(hour) ?? []), f]);
  }
  return hours;
});
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
/** Picking an hour picks a frame in it, so the hour on screen is always the shown frame's. */
const shownHour = computed(() => slotOf(props.resolved.time)?.slice(0, 2));

/** An hour keeps the minutes of the frame on screen when it has them, else takes its first frame. */
function pickHour(hour: string) {
  const inHour = byHour.value.get(hour);
  if (!inHour) return;
  const minutes = slotOf(props.resolved.time)?.slice(3);
  choose(inHour.find((f) => slotOf(f)!.endsWith(`:${minutes}`)) ?? inHour[0]);
}

/** Greyed out when that hour or day has no picture, rather than landing somewhere else. */
const shortcuts = computed(() => {
  const t = current.value;
  if (t === undefined || shape.value !== "slots") return [];
  return [
    { label: "−1 d", name: "One day earlier", delta: -DAY },
    { label: "−1 h", name: "One hour earlier", delta: -HOUR },
    { label: "+1 h", name: "One hour later", delta: HOUR },
    { label: "+1 d", name: "One day later", delta: DAY },
  ].map((s) => {
    const target = timeShiftedBy(props.domain, t, s.delta);
    return Object.assign(s, { time: target === undefined ? undefined : formatTime(target, props.domain.precision) });
  });
});

// ------------------------------------------------------------------------------ every pane

/** The satellite panes, which are the ones a moment can be shown on. */
const matchable = computed(() =>
  panes.value.filter((p) => {
    const layer = findLayer(p.layerId);
    return layer !== undefined && showsMoment(layer);
  }),
);

/** Syncing is offered from a satellite pane while another has Times to share, and always turned off where it was turned on. */
const canSync = computed(() => showsMoment(props.layer) && (matchable.value.length > 1 || timesSynced.value));

/**
 * Copying once is offered while not synced, when it would change something: following, only while
 * some satellite pane is fixed.
 */
const canMatch = computed(
  () => !timesSynced.value && showsMoment(props.layer) && matchable.value.length > 1 && (!props.following || matchable.value.some((p) => p.time !== undefined)),
);

/** The other satellite panes a copy or sync reaches, counted for the buttons. */
const others = computed(() => {
  const n = Math.max(0, matchable.value.length - 1);
  return `${n} pane${n === 1 ? "" : "s"}`;
});

/** Following the latest is what gets shared when this pane follows it; otherwise the moment on screen. */
const applyTip = computed(() =>
  props.following
    ? "Once: each other satellite pane follows its own newest picture."
    : "Once: each other satellite pane shows its own picture of this moment and stops following the latest.",
);

function showOnEveryPane() {
  showTimeOnEveryPane(props.following ? undefined : props.resolved.time);
  emit("done");
}

/** Turned on from this pane, every satellite pane starts at its Time. */
function setSynced(on: boolean) {
  if (on) syncTimes(props.following ? undefined : props.resolved.time);
  else unsyncTimes();
}
</script>

<template>
  <!-- Focusable itself, so opening the popover lands here rather than on the chip, which would
       otherwise open wearing a focus ring. Tab still reaches the chip first. -->
  <div data-time-panel tabindex="-1" class="w-full space-y-3 p-3 outline-none sm:w-[19rem]">
    <!-- The chip shares the row of the Time it describes, centred on it. -->
    <div>
      <p class="text-muted text-[10px] font-semibold tracking-wide uppercase">{{ spec.label }}</p>
      <div class="flex items-center justify-between gap-2">
        <p class="text-highlighted text-sm font-medium tabular-nums">{{ humanTime(resolved.time) }}</p>
        <UTooltip :text="followChip.tip">
          <UButton
            size="xs"
            :color="followChip.color"
            :variant="followChip.variant"
            :icon="followChip.icon"
            :label="followChip.label"
            class="shrink-0 pointer-coarse:py-1.5"
            @click="choose(followChip.time)"
          >
            <!-- The dot the time field shows while following, so the field's dot is read here. -->
            <template v-if="following" #leading>
              <span class="bg-primary size-1.5 rounded-full" aria-hidden="true" />
            </template>
          </UButton>
        </UTooltip>
      </div>
      <p class="text-muted text-[11px]">{{ ago(resolved.time) }}</p>
    </div>

    <!-- Vintages and snapshots: every one, with its age. -->
    <div v-if="shape === 'list'" class="border-default max-h-60 overflow-y-auto rounded border" role="group" :aria-label="spec.label">
      <button
        v-for="option in options"
        :key="option"
        type="button"
        class="hover:bg-elevated flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs pointer-coarse:py-2.5"
        :class="option === resolved.time ? 'bg-primary/10' : ''"
        :aria-pressed="option === resolved.time"
        @click="chooseAndClose(option)"
      >
        <!-- A column of its own on every row, so the check never pushes the ages out of line. -->
        <span class="flex size-3.5 shrink-0 items-center" aria-hidden="true">
          <UIcon v-if="option === resolved.time" name="i-lucide-check" class="text-primary size-3.5" />
        </span>
        <span class="text-highlighted flex-1 tabular-nums">{{ humanTime(option) }}</span>
        <span class="text-muted text-[11px] tabular-nums">{{ ago(option) }}</span>
      </button>
    </div>

    <template v-else>
      <!-- Native on a phone: its own date picker is the better one there. -->
      <!-- Keyed on the skip, so the field shows the day taken even when it is the one already shown. -->
      <UInput
        v-if="native"
        :key="skipped?.at"
        type="date"
        :model-value="day"
        :min="bounds.min"
        :max="bounds.max"
        :aria-label="`${spec.label} (UTC date)`"
        class="w-full"
        @update:model-value="onNative"
      />
      <UCalendar
        v-else
        :model-value="calendarValue"
        :min-value="calendarMin"
        :max-value="calendarMax"
        :is-date-unavailable="isSkipped"
        :week-starts-on="1"
        size="sm"
        fixed-weeks
        @update:model-value="onCalendar"
      />
      <p v-if="native && skipped?.shown === day" class="text-warning text-[11px] leading-snug" role="status">
        No pictures on {{ humanTime(skipped.asked) }}. Showing {{ humanTime(skipped.shown) }}.
      </p>
      <p class="text-dimmed text-[10px] leading-snug">{{ native ? "Days in UTC." : "Days in UTC. Struck-through days have no picture." }}</p>
    </template>

    <!-- Sub-daily: the hours of the day, then the frames in the chosen hour. A missing hour or frame
         is a disabled button, where the old list simply left it out. -->
    <div v-if="shape === 'slots'" class="space-y-2">
      <div>
        <p class="text-muted mb-1 text-[10px] font-semibold tracking-wide uppercase">Hour (UTC)</p>
        <div class="grid grid-cols-8 gap-1">
          <UButton
            v-for="hour in HOURS"
            :key="hour"
            size="xs"
            :label="hour"
            v-bind="pressed(hour === shownHour, 'soft')"
            :disabled="!byHour.has(hour)"
            class="justify-center px-0 font-mono text-[10px] pointer-coarse:py-1.5"
            :aria-label="`${hour}:00 UTC`"
            @click="pickHour(hour)"
          />
        </div>
      </div>
      <div v-if="shownHour && (byHour.get(shownHour)?.length ?? 0) > 1">
        <p class="text-muted mb-1 text-[10px] font-semibold tracking-wide uppercase">Frame</p>
        <!-- Six columns: the ten-minute layers' six frames an hour sit on one line, as the hours
             above sit in rows of eight. A five-minute layer gets two rows of six. -->
        <div class="grid grid-cols-6 gap-1">
          <UButton
            v-for="frame in byHour.get(shownHour!)"
            :key="frame"
            size="xs"
            :label="slotOf(frame)"
            v-bind="pressed(frame === resolved.time, 'soft')"
            class="justify-center px-0 font-mono text-[10px] pointer-coarse:py-1.5"
            @click="choose(frame)"
          />
        </div>
      </div>
      <div class="grid grid-cols-4 gap-1">
        <UButton
          v-for="shortcut in shortcuts"
          :key="shortcut.label"
          size="xs"
          color="neutral"
          variant="outline"
          :label="shortcut.label"
          :aria-label="shortcut.name"
          :disabled="shortcut.time === undefined"
          class="justify-center font-mono text-[10px] pointer-coarse:py-1.5"
          @click="choose(shortcut.time)"
        />
      </div>
    </div>

    <!-- The other satellite panes: the same moment everywhere, GOES-East beside Meteosat at one
         instant, once or for as long as the panes stay synced. Basemaps keep their own Time. -->
    <div v-if="canSync" class="border-default space-y-1.5 border-t pt-3">
      <div class="flex gap-1.5">
        <UTooltip v-if="!timesSynced" :text="applyTip">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-copy"
            :label="`Apply to ${others}`"
            :disabled="!canMatch"
            class="flex-1 justify-center pointer-coarse:py-1.5"
            @click="showOnEveryPane"
          />
        </UTooltip>
        <UTooltip :text="timesSynced ? 'Click to let each pane keep its own Time again.' : 'Every satellite pane takes this Time, and moves whenever any of them changes.'">
          <UButton
            size="xs"
            v-bind="pressed(timesSynced, 'soft')"
            icon="i-lucide-link"
            :label="timesSynced ? `In sync with ${others}` : 'Keep in sync'"
            class="flex-1 justify-center pointer-coarse:py-1.5"
            @click="setSynced(!timesSynced)"
          />
        </UTooltip>
      </div>
    </div>
  </div>
</template>
