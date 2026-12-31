import { useEffect, useRef, useState, type ReactNode } from "react";
import { createSideSwipe, useZoomed, type SwipeStep } from "../side-swipe";

const SWITCH = "[data-segmented-control]";
const PANE = "[data-page-pane]";
// `focusVisible` is not in every version of the DOM types; a browser that does not know it ignores it.
const TAP_FOCUS: FocusOptions & { focusVisible: boolean } = {
  preventScroll: true,
  focusVisible: false,
};

/** The switch whose content this is: the nearest one before it. */
function switchBefore(content: Element): Element | null {
  for (let at = content.previousElementSibling; at; at = at.previousElementSibling) {
    const found = at.matches(SWITCH) ? at : at.querySelector(SWITCH);
    if (found) return found;
  }
  return null;
}

/** A tap on the segment beside the chosen one, without wrapping at the ends. A switched-off feature has no segment. */
function tapNeighbour(control: Element, step: SwipeStep): void {
  const segments = [...control.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")];
  const chosen = segments.findIndex((s) => s.getAttribute("aria-pressed") === "true");
  const to = chosen < 0 ? undefined : segments[chosen + (step === "next" ? 1 : -1)];
  // No ring, as after a tap: Chromium draws one on a focus a script moves while the document saw no pointer focus yet.
  to?.focus(TAP_FOCUS);
  to?.click();
}

/**
 * The content under a section switch (`SegmentedControl`), which a sideways swipe moves through: the finger's way to what a
 * tap on the next or previous segment does (US-QS-34, SG-TOUCH-07, WCAG 2.5.1). Opt-in: only a switch between sections of a
 * page gets it, never a filter, a grouping, an order or a form value. It adds no box. The swipe counts on the whole page
 * below the switch, the free space under short or empty content included: on the pane of a pushed page beside a list, else
 * on the whole of `main`. What counts as a swipe is `createSideSwipe`, with its elements that keep the sideways swipe.
 * With `off` there is no swipe: for a width from which the page hides its switch and shows the sections side by side.
 */
export function SectionSwipe({ children, off = false }: { children: ReactNode; off?: boolean }) {
  const content = useRef<HTMLDivElement>(null);
  const [swipe] = useState(createSideSwipe);
  const zoomed = useZoomed();
  useEffect(() => swipe.cancel, [swipe]);
  // After every render: the switch comes and goes with the view of the page.
  useEffect(() => {
    const own = content.current;
    const area = own?.closest<HTMLElement>(`${PANE}, main`) ?? own?.parentElement;
    if (off || !own || !area || !switchBefore(own)) return;
    const down = (event: PointerEvent) => {
      swipe.cancel();
      const control = switchBefore(own);
      if (!control || own.closest("[hidden], [inert]")) return;
      // Only below the switch, and not on a page that stands in the pane beside this list.
      if (event.clientY < control.getBoundingClientRect().bottom) return;
      const pane = (event.target as Element).closest(PANE);
      if (pane && pane !== area && area.contains(pane)) return;
      swipe.down(event, area);
    };
    const up = (event: PointerEvent) =>
      swipe.up(event, area, (step) => {
        const control = switchBefore(own);
        if (control) tapNeighbour(control, step);
      });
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
  return (
    <div ref={content} className="contents">
      {children}
    </div>
  );
}
