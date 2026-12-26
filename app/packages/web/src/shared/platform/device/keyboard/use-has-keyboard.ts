import { useSyncExternalStore } from "react";

/**
 * A device with a mouse, a trackpad or a pen has a keyboard beside it; a touch-only phone has none (`any-pointer: fine` does not
 * match). Keyboard shortcut controls show only where there is one (Q16, SG-SYS-05).
 */
const FINE_QUERY = "(any-pointer: fine)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(FINE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Where the media query is not known (no `matchMedia`), the device counts as having a keyboard: nothing is hidden by guess. */
const read = () => typeof window.matchMedia !== "function" || window.matchMedia(FINE_QUERY).matches;

/** True where the keeper may use keyboard shortcuts: a fine pointer is present; follows a mouse that is plugged in. */
export function useHasKeyboard(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}
