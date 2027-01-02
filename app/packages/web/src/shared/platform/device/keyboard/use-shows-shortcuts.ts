import { useSyncExternalStore } from "react";

/**
 * A touch device: its primary input cannot hover and is coarse. Keyboard shortcut hints, key icons, the help entry and the
 * setting stay hidden there, also with a connected keyboard or mouse; the keys themselves keep working (US-QS-11, SG-SYS-05,
 * issue 2652).
 */
const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(TOUCH_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Where the media query is not known (no `matchMedia`), nothing is hidden by guess. */
const read = () =>
  typeof window.matchMedia !== "function" || !window.matchMedia(TOUCH_QUERY).matches;

/** True where the app shows what serves a hardware keyboard: everywhere but on touch devices. */
export function useShowsShortcuts(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}
