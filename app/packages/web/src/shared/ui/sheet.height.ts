import * as React from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useScrollAccess } from "@/shared/ui/dialog.scroll-access";
import { useReducedMotion } from "@/shared/platform/device/motion/use-reduced-motion";
import {
  announcement,
  sheetHeights,
  type Detent,
  type Heights,
  type Release,
  type SheetKind,
} from "./sheet.detents";
import { useContentSwipe } from "./sheet.content-swipe";
import { useHandleDrag } from "./sheet.handle-drag";
import { useKeyboardSafe } from "./sheet.keyboard";
import { windowHeight } from "./sheet.cramped";
import { useSheetMeasure } from "./sheet.measure";

/** The part of the window that the status bar or a notch covers at the top, in px (`env(safe-area-inset-top)`, 0 where there is none). */
function safeTop(): number {
  const probe = document.createElement("div");
  probe.setAttribute(
    "style",
    "position:fixed;top:0;visibility:hidden;padding-top:env(safe-area-inset-top, 0px)",
  );
  document.body.appendChild(probe);
  const inset = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return inset;
}

/** The visible height of the window, which the keyboard and a zoom shrink: it changes with the window and the visual viewport. */
function useWindowHeight(): number {
  const [height, setHeight] = React.useState(windowHeight);
  React.useEffect(() => {
    const read = () => setHeight(windowHeight());
    window.addEventListener("resize", read);
    window.visualViewport?.addEventListener("resize", read);
    return () => {
      window.removeEventListener("resize", read);
      window.visualViewport?.removeEventListener("resize", read);
    };
  }, []);
  return height;
}

/**
 * The height of the sheet as the CSS variables its classes read (`h-(--sheet-height)`, `max-h-[var(--sheet-max,90dvh)]`,
 * `min-h-(--sheet-min)`, DS-32; US-QS-15): a fitting sheet is as high as its content (`auto`) and at most 3/4 of the window,
 * a sheet of `halfHeight` at least `floor`; a sheet with two heights has the one it is at, or the height the finger drags it
 * to; a sheet with full height only has that. The highest height stays the limit while the height changes, so a sheet that
 * gets lower is not cut off at once and slides.
 */
function sheetVars(
  at: { kind: SheetKind; mode: Detent; dragged: number | null; floor: number },
  heights: Heights,
): React.CSSProperties {
  const { kind, mode, dragged, floor } = at;
  const vars = (height: string, max: number, min?: number) =>
    ({
      "--sheet-height": height,
      "--sheet-max": `${max}px`,
      ...(min ? { "--sheet-min": `${min}px` } : {}),
    }) as React.CSSProperties;
  if (kind === "fit") return vars("auto", heights.partial, floor);
  const height = kind === "full" || mode === "full" ? heights.full : heights.partial;
  return vars(`${kind === "two" ? (dragged ?? height) : height}px`, heights.full);
}

type Options = {
  title: string;
  open: boolean;
  /** The sheet's element, once it is on the page. */
  sheet: HTMLElement | null;
  /** The window has no room for the full header (an open keyboard at a large text size): the sheet has no handle. */
  cramped: boolean;
  closeRefusals: number;
  /** The sheet asks to close: a drag on the handle that ends far below its opening height. */
  onOpenChange: (open: boolean) => void;
  /** The sheet is at least half a window high, also with a short content (a list that loads, owner decision 2026-11-22, issue 2424). */
  halfHeight?: boolean | undefined;
  /** The sheet opens at full height, and keeps both heights ("Messen", the forms of a plant, SG-SHEET-02). */
  fullHeight?: boolean | undefined;
};

/**
 * What the page says about the heights: which the sheet has, the least one of a sheet of `halfHeight` and the three of this
 * window, with the opening height of a long sheet where its content has been measured (`sheet.measure.ts`).
 */
function useMeasuredHeights(o: Options, header: HTMLElement | null, body: HTMLElement | null) {
  const visible = useWindowHeight();
  const base = React.useMemo(() => sheetHeights(visible, safeTop()), [visible]);
  const { kind, opening, floor } = useSheetMeasure({ sheet: o.sheet, header, body }, base, o.open, {
    halfHeight: o.halfHeight === true,
    fullHeight: o.fullHeight === true,
  });
  const heights = React.useMemo(
    () => ({ ...base, partial: opening ?? base.partial }),
    [base, opening],
  );
  return { visible, kind, floor, heights };
}

/** What the handle of a sheet with two heights needs for the keyboard and the screen reader. */
function handleKeys(title: string, mode: Detent, heights: Heights, select: (next: Detent) => void) {
  const opening = Math.round((heights.partial / heights.full) * 100);
  return { mode, opening, valueText: announcement(title, mode), select };
}

/**
 * The heights of a bottom sheet (US-QS-15, owner decision 4 of 2026-11-21, issue 2412; US-QS-32, SG-SHEET-02; issue 3074). The
 * sheet opens at the height of its content when that fits within 3/4 of the visible window, else at 3/4, trimmed so that the
 * lower edge ends inside no control (`fullHeight`: at full height); a longer content scrolls inside it. A sheet with two heights
 * changes between them by a drag on its handle, by a tap on it, by the arrow keys of the handle and, at its opening height, by
 * the first scroll of the content upward (it grows first), and each change reaches the screen reader as a polite announcement
 * with the sheet's title. There is no button for the height. Without motion the sheet snaps. Gives the refs of the header and the body to measure, the attributes and the style of the
 * sheet, the drag and the tap of the handle, `grow` for the content, and `keys` for the handle, both only while there are
 * two heights.
 */
export function useSheetHeight(o: Options) {
  const [header, headerRef] = React.useState<HTMLElement | null>(null);
  const [body, bodyRef] = React.useState<HTMLElement | null>(null);
  const { visible, kind, floor, heights } = useMeasuredHeights(o, header, body);
  useScrollAccess(body);
  useKeyboardSafe(o.sheet, body, visible);
  const [mode, setMode] = React.useState<Detent>(o.fullHeight === true ? "full" : "partial");
  const [dragged, setDragged] = React.useState<number | null>(null);
  const announce = useAnnounce();
  const reduced = useReducedMotion();
  // A sheet that opens again starts at its own height, and one whose close the parent refused takes its height back.
  const opensFull = o.fullHeight === true;
  React.useLayoutEffect(() => {
    if (o.open) {
      setMode(opensFull ? "full" : "partial");
      setDragged(null);
    }
  }, [o.open, opensFull]);
  React.useLayoutEffect(() => setDragged(null), [o.closeRefusals]);
  const select = (next: Detent) => {
    if (next === mode) return;
    setMode(next);
    // On the handle the value text says it (`keys`): one announcement, not two. Toggle and drag have no value to read.
    if (!document.activeElement?.hasAttribute("data-sheet-handle"))
      announce?.announce(announcement(o.title, next));
  };
  const options = {
    sheet: o.sheet,
    kind,
    heights,
    onHeight: setDragged,
    onRelease: (release: Release) => {
      if (release.close) o.onOpenChange(false);
      else if (release.detent) select(release.detent);
    },
  };
  const handle = useHandleDrag(options);
  const adjustable = kind === "two" && !o.cramped;
  // A swipe down on the content at its top drags the sheet as the handle does (US-QS-15); a swipe up at the opening height first grows it.
  const grow = adjustable && mode === "partial" ? () => select("full") : undefined;
  useContentSwipe(options, body, grow);
  // A tap on the handle switches the height; a press that was a drag does not (US-QS-32, SG-SHEET-02).
  const tap = () => {
    if (adjustable && !handle.wasDrag()) select(mode === "full" ? "partial" : "full");
  };
  return {
    headerRef,
    bodyRef,
    drag: { onPointerDown: handle.onPointerDown, onClick: tap },
    attributes: {
      "data-sheet-height": kind,
      "data-sheet-motion": reduced ? "snap" : "slide",
      style: sheetVars({ kind, mode, dragged, floor }, heights),
    },
    keys: adjustable ? handleKeys(o.title, mode, heights, select) : undefined,
  };
}
