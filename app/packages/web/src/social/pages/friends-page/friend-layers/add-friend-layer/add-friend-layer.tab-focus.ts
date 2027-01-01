import { useLayoutEffect, useRef } from "react";

/**
 * A tap or a key leaves the focus on its tab. After the question of a discard no control holds it, so the tab that shows
 * then takes it (WCAG 2.4.3). The first tab takes none: the layer chooses where it opens.
 */
export function useTabFocus(tab: string) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(tab);
  useLayoutEffect(() => {
    if (shown.current === tab) return;
    shown.current = tab;
    if (document.activeElement === document.body)
      box.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [tab]);
  return box;
}
