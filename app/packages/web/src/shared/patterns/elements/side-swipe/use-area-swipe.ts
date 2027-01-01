import { useEffect, useState, type RefObject } from "react";
import { createSideSwipe, useZoomed, type SwipeStep } from "./side-swipe";

const PANE = "[data-page-pane]";

export type AreaSwipeRules = {
  /** Whether there is anything to swipe to; without it no listener and no `touch-action` is set. */
  active: (own: Element) => boolean;
  /** Whether a touch counts; without it every touch in the area does. */
  accepts?: (event: PointerEvent, own: Element) => boolean;
  onStep: (step: SwipeStep, own: Element) => void;
};

/**
 * The page-wide swipe of a page (US-QS-34, SG-TOUCH-03): the area is the pane of a pushed page beside a list, else the
 * whole of `main`, so the free space below short content counts too. A page in a pane beside the area keeps its own touches,
 * and a hidden or inert page takes none. What counts as a swipe is `createSideSwipe`. `content` is any element of the page.
 */
export function useAreaSwipe(content: RefObject<Element | null>, rules: AreaSwipeRules): void {
  const [swipe] = useState(createSideSwipe);
  const zoomed = useZoomed();
  useEffect(() => swipe.cancel, [swipe]);
  // After every render: what there is to swipe to comes and goes with the view of the page.
  useEffect(() => {
    const own = content.current;
    const area = own?.closest<HTMLElement>(`${PANE}, main`) ?? own?.parentElement;
    if (!own || !area || !rules.active(own)) return;
    const down = (event: PointerEvent) => {
      swipe.cancel();
      if (own.closest("[hidden], [inert]")) return;
      const pane = (event.target as Element).closest(PANE);
      if (pane && pane !== area && area.contains(pane)) return;
      if (rules.accepts && !rules.accepts(event, own)) return;
      swipe.down(event, area);
    };
    const up = (event: PointerEvent) => swipe.up(event, area, (step) => rules.onStep(step, own));
    area.addEventListener("pointerdown", down);
    area.addEventListener("pointerup", up);
    area.addEventListener("pointercancel", swipe.cancel);
    const before = area.style.touchAction;
    if (!zoomed) area.style.touchAction = "pan-y pinch-zoom";
    return () => {
      area.removeEventListener("pointerdown", down);
      area.removeEventListener("pointerup", up);
      area.removeEventListener("pointercancel", swipe.cancel);
      area.style.touchAction = before;
    };
  });
}
