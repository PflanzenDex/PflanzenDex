import { useSyncExternalStore } from "react";

/**
 * Tailwind `lg` (1024 px): from this width the sidebar replaces the tab bar and a pushed page is a pane beside the list
 * (US-QS-15, US-QS-32). A layer is a centred form sheet from `md` (768 px, `useIsMd`), over the split view from this width on.
 */
const LG_QUERY = "(min-width: 1024px)";

function subscribeLg(onChange: () => void): () => void {
  const query = window.matchMedia(LG_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * True from the `lg` breakpoint (1024 px) up; follows viewport changes live. Its own module, not `use-breakpoint`: the
 * start frame reads `useIsMd` from there, and the lazy pages that read this one must not add it to the start (issue 2242).
 */
export function useIsLg(): boolean {
  return useSyncExternalStore(
    subscribeLg,
    () => window.matchMedia(LG_QUERY).matches,
    () => false,
  );
}
