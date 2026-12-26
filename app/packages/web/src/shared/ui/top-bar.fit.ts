import * as React from "react";

/** Where the title stands in the bar: between the two buttons, or in a row of its own under them. */
const BETWEEN = "between";
const BELOW = "below";

/** Whether the text of a button is set on more than one line (a range over its text has a box for each line). */
function wraps(button: Element): boolean {
  return Array.from(button.childNodes).some((node) => {
    if (node.nodeType !== Node.TEXT_NODE) return false;
    const range = document.createRange();
    range.selectNodeContents(node);
    return typeof range.getClientRects === "function" && range.getClientRects().length > 1;
  });
}

/**
 * Whether a control of the bar, "Abbrechen" or the confirming action, wraps its label in the `between` form: the two outer columns
 * are as wide as each other (`1fr`), so a long title leaves the one with the longer label too little ("Notiz / sichern" next to
 * "Notizen" at 360 px, issue 1889, M3, SG-SHAPE-02). With the title below, the controls share the width in halves.
 */
function controlWraps(bar: HTMLElement): boolean {
  return Array.from(
    bar.querySelectorAll("[data-top-bar-leading] button, [data-top-bar-trailing] button"),
  ).some(wraps);
}

/**
 * Decides where the title of a top bar stands (US-QS-32, SG-SHEET-04): between the leading and the trailing control while it
 * fits there on one line and no control of the bar wraps its label, else in a row of its own under them (200 % text, 360 px). The state is the `data-title` attribute of
 * the bar, which the classes read, so a change needs no render: the bar is put in the `between` form, measured, and put
 * back to `below` when the title overflows its cell. It measures again whenever the bar, a cell or the title changes size, and
 * whenever what the bar holds changes: a control that comes in is measured before the next paint, so the title never stands
 * between for one frame and then drops (US-QS-14), and a title that overflows its cell by a word changes no size. A title that
 * is read to assistive technology only (`silent`) takes no room: it stays `between`, its clipped box is no overflow.
 */
export function useTitleFit(
  bar: React.RefObject<HTMLElement | null>,
  title: React.RefObject<HTMLElement | null>,
  silent = false,
): void {
  React.useLayoutEffect(() => {
    const barElement = bar.current;
    const titleElement = title.current;
    if (!barElement || !titleElement) return;
    if (silent) {
      barElement.dataset.title = BETWEEN;
      return;
    }
    const fit = () => {
      barElement.dataset.title = BETWEEN;
      // One pixel of rounding is no overflow.
      const overflows = titleElement.scrollWidth > titleElement.clientWidth + 1;
      barElement.dataset.title = overflows || controlWraps(barElement) ? BELOW : BETWEEN;
    };
    fit();
    const content = typeof MutationObserver === "function" ? new MutationObserver(fit) : null;
    content?.observe(barElement, { characterData: true, childList: true, subtree: true });
    if (typeof ResizeObserver !== "function") return () => content?.disconnect();
    const observer = new ResizeObserver(fit);
    observer.observe(barElement);
    Array.from(barElement.children).forEach((cell) => observer.observe(cell));
    return () => {
      observer.disconnect();
      content?.disconnect();
    };
  }, [bar, title, silent]);
}
