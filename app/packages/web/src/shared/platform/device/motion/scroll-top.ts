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
 * Scrolls the page, the one scroll view of a page (SG-LIST-02), so that `target` stands below the top bar and below the sticky
 * heading of its group, when it has one (SG-LIST-06): the room is the top bar's clearance (the scroll padding of `html`, written
 * by the shell) plus the heading's height. Smooth unless motion is reduced; `instant` for a drag.
 */
export function scrollPageTo(target: HTMLElement, instant = false): void {
  const heading = target
    .closest("[data-group-key]")
    ?.querySelector<HTMLElement>("[data-group-heading]");
  const headingRoom = heading?.getBoundingClientRect().height ?? 0;
  const barRoom = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const top = target.getBoundingClientRect().top + window.scrollY - barRoom - headingRoom;
  window.scrollTo({ top, behavior: instant || motionReduced() ? "auto" : "smooth" });
}
