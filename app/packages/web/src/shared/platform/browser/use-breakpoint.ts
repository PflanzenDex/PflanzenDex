import { useSyncExternalStore } from "react";

/**
 * Tailwind `md` (768 px, DS-23, DS-24, US-QS-32): from this width modals are dialogs and lists are tables. It is the regular
 * width of the HIG size classes: a full-screen iPad is regular in both orientations, and its task sheet is a centred form
 * sheet ("Prefer using the page or form sheet presentation styles in an iPadOS app", HIG "Sheets",
 * https://developer.apple.com/design/human-interface-guidelines/sheets). Below it the compact width keeps the bottom sheet with
 * its grabber and detents. The sidebar waits for `lg` (1024 px): "A sidebar requires a large amount of vertical and horizontal
 * space" (HIG "Sidebars", https://developer.apple.com/design/human-interface-guidelines/sidebars).
 */
const MD_QUERY = "(min-width: 768px)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(MD_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(MD_QUERY).matches;
}

/** True from the `md` breakpoint (768 px) up; follows viewport changes live. */
export function useIsMd(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
