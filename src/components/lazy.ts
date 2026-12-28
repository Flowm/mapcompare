import { useToast } from "@nuxt/ui/composables/useToast";
import { useEventListener } from "@vueuse/core";
import { type Component, defineComponent, h, onBeforeUpdate, shallowRef } from "vue";

import { isForeignKey } from "@/composables/useKeyboardShortcuts";

/**
 * Components nobody sees until they open something, kept out of the JavaScript the first paint waits
 * for: a calendar, a command palette and three dialogs are more code than the rest of the interface.
 *
 * They are fetched as soon as the app has settled (`preloadLazy`), so opening one does not wait for
 * the network either.
 */

const fetches: (() => Promise<boolean>)[] = [];

/**
 * A stand-in that fetches `load` once and renders it, typed as the component itself. Not
 * `defineAsyncComponent`, which renders a tick late the first time even when its module has already
 * arrived: the popover then looks for the panel to focus before there is one.
 *
 * A dialog is told by `open`. It is mounted the first time that is true and stays from then on, so it
 * still animates closed and remembers what was typed. A popover's content comes and goes instead.
 */
export function lazy<T>(load: () => Promise<{ default: T }>): T {
  const loaded = shallowRef<Component>();
  let pending: Promise<boolean> | undefined;
  /**
   * Whether it arrived. A failure is forgotten, so that the next call asks again. That finds it in
   * Chromium and Firefox; Safari remembers a module it failed to fetch until the page is reloaded.
   */
  const fetchOnce = () =>
    (pending ??= load().then(
      (module) => {
        loaded.value = module.default as Component;
        return true;
      },
      () => {
        pending = undefined;
        return false;
      },
    ));
  fetches.push(fetchOnce);

  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      const toast = useToast();
      const close = () => (attrs["onUpdate:open"] as ((open: boolean) => void) | undefined)?.(false);

      let asking = false;
      async function ask() {
        if (loaded.value || asking || attrs.open === false) return;
        asking = true;
        const arrived = await fetchOnce();
        asking = false;
        if (arrived) return;
        toast.add({
          title: "Could not load this part of the app",
          description: "Check your connection, then reload the page. The comparison stays as it is.",
          icon: "i-lucide-wifi-off",
          color: "error",
          duration: 10_000,
          actions: [{ label: "Reload", icon: "i-lucide-rotate-cw", onClick: () => window.location.reload() }],
        });
        // Closed, so that opening it again is a change, which asks again.
        close();
      }
      void ask();
      onBeforeUpdate(() => void ask());

      // Nothing has the focus yet, so what is typed at it would reach the app's shortcuts.
      useEventListener(
        window,
        "keydown",
        (event: KeyboardEvent) => {
          if (!asking || attrs.open === false || isForeignKey(event)) return;
          // A popover closes itself.
          if (event.key === "Escape" && attrs.open) close();
          else if (event.key.length !== 1) return;
          event.stopImmediatePropagation();
          event.preventDefault();
        },
        { capture: true },
      );

      let opened = false;
      return () => {
        opened ||= attrs.open !== false;
        return opened && loaded.value ? h(loaded.value, attrs, slots) : null;
      };
    },
  }) as T;
}

export const AddLayerDialog = lazy(() => import("@/components/AddLayerDialog.vue"));
export const KeysDialog = lazy(() => import("@/components/KeysDialog.vue"));
export const LayerPickerList = lazy(() => import("@/components/LayerPickerList.vue"));
export const LocationSearchDialog = lazy(() => import("@/components/LocationSearchDialog.vue"));
export const SourcesDialog = lazy(() => import("@/components/SourcesDialog.vue"));
export const TimePanel = lazy(() => import("@/components/TimePanel.vue"));

/** Long enough for the first tiles to be asked for, short of anyone reaching for a menu. */
const SETTLE_MS = 1000;

/** Fetches every lazy component once the first tiles are on their way. */
export function preloadLazy(): void {
  setTimeout(() => fetches.forEach((fetchOnce) => void fetchOnce()), SETTLE_MS);
}
