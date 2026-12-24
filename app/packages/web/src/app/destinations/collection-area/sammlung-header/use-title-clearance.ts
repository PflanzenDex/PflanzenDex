import { useLayoutEffect, type RefObject } from "react";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";

/**
 * Tells the sticky group headings of the list how tall the stuck title row is (issue 2797, SG-LIST-06). From `lg` the title
 * row sticks at the top of the page; a group heading that sticks at the top as well would stand on it. The height of the row is
 * written as `--title-clearance` on the document, as the shell writes `--header-clearance` for the top bar, and the headings
 * stick below it (`GroupedList`). The value follows the row when it changes its size (a longer title at a larger text size, a
 * wrapped action) and goes when the page does. Below `lg` the row is in the top bar and sticks nowhere: no value, so the
 * variable reads 0.
 */
export function useTitleClearance(row: RefObject<HTMLElement | null>): void {
  const wide = useIsLg();
  useLayoutEffect(() => {
    const el = row.current;
    if (!el || !wide) return;
    const html = document.documentElement.style;
    const write = () =>
      html.setProperty("--title-clearance", `${el.getBoundingClientRect().height}px`);
    write();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(write) : null;
    // The border box: the padding below the text is part of what the headings stay clear of.
    observer?.observe(el, { box: "border-box" });
    return () => {
      observer?.disconnect();
      html.removeProperty("--title-clearance");
    };
  }, [row, wide]);
}
