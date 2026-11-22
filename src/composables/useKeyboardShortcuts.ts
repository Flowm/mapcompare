import { useEventListener } from "@vueuse/core";

import { modeForKey } from "@/lib/mode";

import { useAppState } from "./useAppState";

/**
 * A handful of shortcuts, not a system.
 *
 * `1`-`4` set the pane count, `s` switches to swipe, and blink has two: `b` held flips the layer
 * for as long as you hold it, `Space` latches the flip. Hold is how you spot a subtle difference,
 * because returning to the reference layer takes no thought; the latch is for when you want to
 * stay on the other layer and look properly. The on-screen control does the same as `Space`.
 *
 * `,` and `.` step the active pane's Time; TimeControl handles them, since it holds the Times.
 * `g` switches between the flat map and the globe.
 */
/**
 * Whether a key event is somebody typing rather than reaching for a shortcut.
 *
 * Exported because the search bar's `/` needs exactly the same guard, and two copies would drift:
 * the moment one of them learns about a new kind of field, the other one starts eating keystrokes.
 *
 * Nuxt UI's selects and menus are not native fields: they are buttons and divs with ARIA roles, and
 * they read letters and digits as typeahead. Without the role check, typing "2" in a time list
 * would also switch the deck to two panes.
 */
const TYPEAHEAD = '[role="combobox"], [role="listbox"], [role="menu"]';

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.closest(TYPEAHEAD) !== null;
}

/** Whether a keydown belongs to something else: a modified chord, or somebody typing. */
export function isForeignKey(event: KeyboardEvent): boolean {
  return event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target);
}

/**
 * The keys that step a pane's Time, like its ◀ ▶. One table for the handler and the tooltips.
 * Comma and full stop are unshifted on both US and German layouts; brackets need Alt on a German
 * Mac, which the modifier guard would swallow.
 */
export const TIME_STEP_KEYS = { previous: ",", next: "." } as const;

/** The key that switches the globe on and off. Exported for the toggle's tooltip, as `MODE_KEYS` is. */
export const GLOBE_KEY = "g";

export function timeStepForKey(key: string): keyof typeof TIME_STEP_KEYS | undefined {
  if (key === TIME_STEP_KEYS.previous) return "previous";
  if (key === TIME_STEP_KEYS.next) return "next";
  return undefined;
}

export function useKeyboardShortcuts() {
  const { mode, setMode, setBlinkTopVisible, toggleBlink, toggleGlobe } = useAppState();

  /** Space and Enter already activate these, so handling it here would fire the action twice. */
  function isActivatable(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return ["BUTTON", "A", "SUMMARY"].includes(target.tagName);
  }

  useEventListener(window, "keydown", (event: KeyboardEvent) => {
    if (isForeignKey(event)) return;

    // Space is matched on the physical key as well as the character, because it is the one
    // shortcut here whose `key` is a space rather than a letter, and not every source of key
    // events fills that in.
    if (event.key === " " || event.code === "Space") {
      // The latch, and only meaningful in blink mode. Skipped when a focused control would
      // activate on Space anyway, which would otherwise flip twice.
      if (mode.value !== "bl" || isActivatable(event.target)) return;
      if (!event.repeat) toggleBlink();
      event.preventDefault();
      return;
    }

    if (event.key.toLowerCase() === GLOBE_KEY) {
      if (!event.repeat) toggleGlobe();
      event.preventDefault();
      return;
    }

    const target = modeForKey(event.key);
    if (target === undefined) return;
    // B's first press enters blink mode; while in it, holding reveals the lower layer.
    if (target === "bl" && mode.value === "bl") {
      if (!event.repeat) setBlinkTopVisible(false);
    } else {
      setMode(target);
    }
    event.preventDefault();
  });

  useEventListener(window, "keyup", (event: KeyboardEvent) => {
    if (modeForKey(event.key) === "bl" && mode.value === "bl") setBlinkTopVisible(true);
  });

  // A dropped keyup (tab-away mid-hold) would otherwise leave the lower layer stuck on.
  useEventListener(window, "blur", () => {
    if (mode.value === "bl") setBlinkTopVisible(true);
  });
}
