import { motionReduced } from "./motion-setting";

/**
 * Scrolls `scroller` so that `target` stands at its top edge (a jump to a group or to a letter, SG-LIST-06). The movement is
 * smooth unless motion is reduced (US-QS-33, WCAG 2.3.3): then the list is there at once. `instant` is for a drag, which
 * follows the finger without a glide. A box without `scrollTo` (a test
 * without layout) gets its `scrollTop` set.
 */
export function scrollToTop(scroller: HTMLElement, target: HTMLElement, instant = false): void {
  const top =
    target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  if (typeof scroller.scrollTo === "function")
    scroller.scrollTo({ top, behavior: instant || motionReduced() ? "auto" : "smooth" });
  else scroller.scrollTop = top;
}

/**
 * Scrolls the page, the one scroll view of a page (SG-LIST-02), so that `target` stands below the top bar: the browser keeps
 * the scroll padding of `html` (the bar's height, `tokens.css`). Smooth unless motion is reduced; `instant` for a drag.
 */
export function scrollPageTo(target: HTMLElement, instant = false): void {
  target.scrollIntoView?.({
    block: "start",
    behavior: instant || motionReduced() ? "auto" : "smooth",
  });
}
