import * as React from "react";
import { END_ROW } from "./list-end/list-end";

/**
 * How long the box must stay as it is before the measure counts (starting value, assumption): a font or an image that
 * arrives late changes the heights, and the end marker must not come and go with it (SG-STATE-02).
 */
export const SETTLE_MS = 120;

/** The entries of a list: its rows without the loader, retry and end rows, which are not part of what the keeper scrolls. */
function entriesOf(list: HTMLElement): Element[] {
  return Array.from(list.children).filter((row) => !row.hasAttribute(END_ROW));
}

/**
 * Whether the entries reach beyond what the keeper sees. In a marked scroll region (a sheet, a dialog, the side pane) that is
 * the bottom of the region. On a page, where the window is the one scroll view, the end of the list lies beyond the first
 * screen when its last entry ends below the window's bottom at the top of the page (document coordinates). That holds for a
 * long list and for a short list low on the page, and not for a short list that fits the first screen. The entries only
 * are measured, never the end row, so the marker's own row cannot flip the answer (SG-LIST-01). Without layout (jsdom)
 * nothing overflows.
 */
function overflows(list: HTMLElement): boolean {
  const rows = entriesOf(list);
  const last = rows.at(-1);
  if (!last) return false;
  const box = list.closest<HTMLElement>("[data-scroll-region]");
  if (!box) return last.getBoundingClientRect().bottom + window.scrollY > window.innerHeight + 1;
  const end = last.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop;
  return end > box.clientHeight + 1;
}

/**
 * Whether the entries of the list are taller than what shows them (SG-LIST-01: the end marker stays away on a short list that
 * fits). It measures after a settle and again when the box changes size, the window changes height or the loaded entries
 * change. A browser without a ResizeObserver and a test without layout measure nothing: the answer is "no", so no marker shows.
 */
export function useScrollOverflow(
  list: React.RefObject<HTMLElement | null>,
  loaded: number,
): boolean {
  const [over, setOver] = React.useState(false);
  React.useEffect(() => {
    const box = list.current;
    if (!box || typeof ResizeObserver !== "function") return;
    const region = box.closest<HTMLElement>("[data-scroll-region]");
    let timer = 0;
    const measure = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setOver(overflows(box)), SETTLE_MS);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(region ?? box);
    if (!region) window.addEventListener("resize", measure);
    measure();
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [list, loaded]);
  return over;
}
