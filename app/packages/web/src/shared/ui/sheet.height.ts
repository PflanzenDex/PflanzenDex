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
import { useSheetKind } from "./sheet.measure";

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
 * The height of the sheet as the two CSS variables its classes read (`h-(--sheet-height)`, `max-h-[var(--sheet-max,90dvh)]`,
 * DS-32; US-QS-15): a fitting sheet is as high as its content (`auto`) and at most half; a sheet with two heights has the
 * one it is at, or the height the finger drags it to; a sheet with full height only has that. The highest height stays the
 * limit while the height changes, so a sheet that gets lower is not cut off at once and slides.
 */
function sheetVars(
  kind: SheetKind,
  mode: Detent,
  heights: Heights,
  dragged: number | null,
): React.CSSProperties {
  const vars = (height: string, max: number) =>
    ({ "--sheet-height": height, "--sheet-max": `${max}px` }) as React.CSSProperties;
  if (kind === "fit") return vars("auto", heights.half);
  const at = kind === "full" || mode === "full" ? heights.full : heights.half;
  return vars(`${kind === "two" ? (dragged ?? at) : at}px`, heights.full);
}

type Options = {
  title: string;
  open: boolean;
  /** The sheet's element, once it is on the page. */
  sheet: HTMLElement | null;
  /** The window has no room for the full header (an open keyboard at a large text size): the sheet has no handle. */
  cramped: boolean;
  closeRefusals: number;
  /** The sheet asks to close: a drag on the handle that ends far below half height. */
  onOpenChange: (open: boolean) => void;
  /** The sheet opens at half height at least, also with a short content (`SheetKind`, owner decision 2026-11-22, issue 2424). */
  halfHeight?: boolean | undefined;
  /** The sheet opens at full height, and keeps both heights ("Messen", the forms of a plant, SG-SHEET-02). */
  fullHeight?: boolean | undefined;
};

/**
 * The heights of a bottom sheet (US-QS-15, owner decision 4 of 2026-11-21, issue 2412; US-QS-32, SG-SHEET-02). The sheet opens
 * at the height of its content when that fits within half the visible window, else at half height (`fullHeight`: at full
 * height); a longer content scrolls inside it. A sheet with two heights changes between them by a drag on its handle, by a tap
 * on it, by the arrow keys of the handle and, at half height, by the first scroll of the content upward (it grows first), and
 * each change reaches the screen reader as a polite announcement with the sheet's title. There is no button for the height.
 * Without motion the sheet snaps. Gives the refs of the header and the body to measure, the attributes and the style of the
 * sheet, the drag and the tap of the handle, `grow` for the content, and `keys` for the handle, both only while there are
 * two heights.
 */
export function useSheetHeight(o: Options) {
  const visible = useWindowHeight();
  const heights = React.useMemo(() => sheetHeights(visible, safeTop()), [visible]);
  const [header, headerRef] = React.useState<HTMLElement | null>(null);
  const [body, bodyRef] = React.useState<HTMLElement | null>(null);
  const kind = useSheetKind(
    { sheet: o.sheet, header, body },
    heights,
    o.open,
    o.halfHeight === true || o.fullHeight === true,
  );
  useScrollAccess(body);
  useKeyboardSafe(o.sheet, body, visible);
  const [mode, setMode] = React.useState<Detent>(o.fullHeight === true ? "full" : "half");
  const [dragged, setDragged] = React.useState<number | null>(null);
  const announce = useAnnounce();
  const reduced = useReducedMotion();
  // A sheet that opens again starts at its own height, and one whose close the parent refused takes its height back.
  const opensFull = o.fullHeight === true;
  React.useLayoutEffect(() => {
    if (o.open) {
      setMode(opensFull ? "full" : "half");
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
  // A swipe down on the content at its top drags the sheet as the handle does (US-QS-15); a swipe up at half height first grows it.
  const grow = adjustable && mode === "half" ? () => select("full") : undefined;
  useContentSwipe(options, body, grow);
  // A tap on the handle switches the height; a press that was a drag does not (US-QS-32, SG-SHEET-02).
  const tap = () => {
    if (adjustable && !handle.wasDrag()) select(mode === "full" ? "half" : "full");
  };
  return {
    headerRef,
    bodyRef,
    drag: { onPointerDown: handle.onPointerDown, onClick: tap },
    attributes: {
      "data-sheet-height": kind,
      "data-sheet-motion": reduced ? "snap" : "slide",
      style: sheetVars(kind, mode, heights, dragged),
    },
    keys: adjustable ? { mode, valueText: announcement(o.title, mode), select } : undefined,
  };
}
