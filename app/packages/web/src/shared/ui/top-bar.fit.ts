import * as React from "react";

/** Where the title stands in the bar: between the two buttons, or in a row of its own under them. */
const BETWEEN = "between";
const BELOW = "below";

/**
 * Decides where the title of a top bar stands (US-QS-32, SG-SHEET-04): between the leading and the trailing control while it
 * fits there on one line, else in a row of its own under them (200 % text, 360 px). The state is the `data-title` attribute of
 * the bar, which the classes read, so a change needs no render: the bar is put in the `between` form, measured, and put
 * back to `below` when the title overflows its cell. It measures again whenever the bar, a cell or the title changes size, and
 * whenever the text of the title changes (a title that overflows its cell by a word changes no size). A title that is read to
 * assistive technology only (`silent`) takes no room: it stays `between`, its clipped box is no overflow.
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
      barElement.dataset.title =
        titleElement.scrollWidth > titleElement.clientWidth + 1 ? BELOW : BETWEEN;
    };
    fit();
    const text = typeof MutationObserver === "function" ? new MutationObserver(fit) : null;
    text?.observe(titleElement, { characterData: true, childList: true, subtree: true });
    if (typeof ResizeObserver !== "function") return () => text?.disconnect();
    const observer = new ResizeObserver(fit);
    observer.observe(barElement);
    Array.from(barElement.children).forEach((cell) => observer.observe(cell));
    return () => {
      observer.disconnect();
      text?.disconnect();
    };
  }, [bar, title, silent]);
}
