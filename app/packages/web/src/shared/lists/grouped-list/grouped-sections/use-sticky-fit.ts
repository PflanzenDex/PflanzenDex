import { useLayoutEffect, type RefObject } from "react";

/** A sticky heading may cover at most one third of its scroll region (starting value, assumption; SG-LIST-06). */
const MAX_SHARE = 3;

/** The room a sticky heading moves in: the marked region of the sections, else the window less the top bar, the sticky title row and the tab bar. */
function roomOf(region: HTMLElement | null): number {
  if (region) return region.clientHeight;
  // The clearances the shell writes on the document (AppShell, `--header-clearance`, `--bar-clearance`) and the sticky title row
  // of a destination from `md` (`--title-clearance`, SammlungHeader, issue 2797).
  const style = getComputedStyle(document.documentElement);
  const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
  return (
    window.innerHeight - px("--header-clearance") - px("--title-clearance") - px("--bar-clearance")
  );
}

/**
 * Keeps the headings of a long grouped list sticky only while they leave the room (SG-LIST-06, WCAG 1.4.4, 2.4.11): a name that
 * wraps to three lines at 200 % text would cover half of a small region. `box` holds the sections. In a layer the room is
 * the marked region around them; on a page it is the window less the top bar, the sticky title row and the tab bar. The answer is the attribute
 * `data-sticky="on" | "off"` on `box`, which the headings read (`group-data-[sticky=off]/sections:static`). It is measured
 * again when a heading changes its size, when the region changes its size, or, on a page, when the window is resized (one
 * trigger per case). Without layout (a test, a browser without `ResizeObserver`) the headings stay sticky.
 */
export function useStickyFit(box: RefObject<HTMLElement | null>, groups: number): void {
  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const region = root.closest<HTMLElement>("[data-scroll-region]");
    const headings = Array.from(root.querySelectorAll<HTMLElement>("[data-group-heading]"));
    const check = () => {
      const tallest = Math.max(0, ...headings.map((h) => h.offsetHeight));
      const room = roomOf(region);
      root.setAttribute("data-sticky", room > 0 && tallest * MAX_SHARE > room ? "off" : "on");
    };
    check();
    if (typeof ResizeObserver !== "function") {
      if (region) return;
      window.addEventListener("resize", check);
      return () => window.removeEventListener("resize", check);
    }
    const observer = new ResizeObserver(check);
    if (region) observer.observe(region);
    for (const heading of headings) observer.observe(heading);
    if (region) return () => observer.disconnect();
    window.addEventListener("resize", check);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [box, groups]);
}
