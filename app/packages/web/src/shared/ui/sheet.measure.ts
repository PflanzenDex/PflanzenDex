import * as React from "react";
import { sheetKind, trimmedEdge, type Heights, type SheetKind, type Span } from "./sheet.detents";

const rootRem = (): number => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** The regions that the height of the sheet bounds: its body, and the scroll region of a layer's body (`LayerBody`). */
const BOUNDED = "[data-sheet-body], [data-layer-body] > [data-scroll-region]";

/** How far the regions that the sheet bounds overflow: what the sheet leaves them is short of their content by this. */
function overflowOf(sheet: HTMLElement): number {
  let total = 0;
  sheet.querySelectorAll<HTMLElement>(BOUNDED).forEach((region) => {
    total += Math.max(0, region.scrollHeight - region.clientHeight);
  });
  return total;
}

/**
 * The controls of a content that the lower edge of a sheet must not cut (SG-SHEET-02, issue 3074). A label is part of its
 * control: a click on it operates the control.
 */
const CONTROLS = [
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, label',
  '[role="button"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"]',
  '[role="spinbutton"], [role="combobox"], [role="tab"], [role="menuitem"], [role="option"]',
].join(", ");

/**
 * The room of the lines of feedback in a pinned part (`data-sheet-feedback`, issue 2734): the line of a result that a control
 * keeps free under it, so the result moves nothing (SG-FEED-05). It is no title and no action, so it does not count for what they
 * fill of the opening height; else the result that shows in it would turn a layer at its opening height into one at full height.
 */
function feedbackOf(pinned: HTMLElement): number {
  let total = 0;
  pinned.querySelectorAll<HTMLElement>("[data-sheet-feedback]").forEach((line) => {
    total += line.offsetHeight;
  });
  return total;
}

/**
 * What the content leaves in place below its scroll region: the primary action of a layer (`data-sheet-pinned`, `LayerBody`),
 * with the gap of one root font size between them (US-QS-15: title and actions stay, so they count for the opening height),
 * without its lines of feedback (`feedbackOf`).
 */
function pinnedOf(sheet: HTMLElement, rem: number): number {
  let total = 0;
  sheet.querySelectorAll<HTMLElement>("[data-sheet-pinned]").forEach((pinned) => {
    total += pinned.offsetHeight - feedbackOf(pinned) + rem;
  });
  return total;
}

/** The controls of `region` as spans of its scrolled content; a control without height or not shown (a closed disclosure) is none. */
function spansOf(region: HTMLElement): Span[] {
  const origin = region.getBoundingClientRect().top + region.clientTop - region.scrollTop;
  const all = Array.from(region.querySelectorAll(CONTROLS));
  const shown = all.filter((control) => control.checkVisibility?.() ?? true);
  return shown
    .map((control) => {
      const box = control.getBoundingClientRect();
      return { top: box.top - origin, bottom: box.bottom - origin };
    })
    .filter((span) => span.bottom - span.top > 1);
}

/**
 * The opening height of a sheet with two heights: 3/4 of the window, or less where its lower edge would end inside a
 * control (`trimmedEdge`), never below `least`. It is read from the region that scrolls, whose height grows with the
 * sheet's, so any height of the sheet gives the same answer. Null while nothing scrolls (the sheet is at full height with
 * room to spare): the last answer stays.
 */
function openingOf(sheet: HTMLElement, heights: Heights, least: number): number | null {
  const region = Array.from(sheet.querySelectorAll<HTMLElement>(BOUNDED)).find(
    (element) => element.scrollHeight - element.clientHeight > 1,
  );
  if (!region) return null;
  // Where the content ends at 3/4 of the window.
  const edge = region.clientHeight + heights.partial - sheet.offsetHeight;
  const lowest = edge - (heights.partial - least);
  return Math.floor(heights.partial - (edge - trimmedEdge(spansOf(region), edge, lowest)));
}

/** The parts of an open sheet whose size says how high its content is. */
type Parts = { sheet: HTMLElement; header: HTMLElement; body: HTMLElement };

/** What one measure of an open sheet says. */
export type SheetMeasure = {
  kind: SheetKind;
  /** The opening height of a sheet with two heights, trimmed so no control is cut; null while the content is not long. */
  opening: number | null;
  /** The least height of a sheet of `halfHeight` that fits its content; 0 for any other sheet. */
  floor: number;
};

/** What the sheet asks for: half height at least, or full height at once. */
type Wishes = { halfHeight: boolean; fullHeight: boolean };

/**
 * One measure of the sheet, over the last ones while it stays open: the tallest a sheet of `halfHeight` has been (it does
 * not shrink while its list loads, owner decision 2026-11-22, issue 2424), and the opening height. Once the keeper has
 * touched the content (`touched`), the opening height stays, so the sheet does not move under the finger.
 */
function measureSheet(
  { sheet, header }: Parts,
  heights: Heights,
  wishes: Wishes,
  before: { last: SheetMeasure; touched: boolean },
): SheetMeasure {
  const { last, touched } = before;
  const rem = rootRem();
  // The floor of the measure before still bounds the sheet from below. In a shorter window it would pass for the height of
  // the content and become the floor again, so the sheet is read without it.
  sheet.style.minHeight = "0px";
  const height = sheet.offsetHeight;
  const overflow = overflowOf(sheet);
  sheet.style.minHeight = "";
  const chrome = header.offsetHeight + pinnedOf(sheet, rem);
  const kind = sheetKind({ height, overflow, chrome, rem }, heights, wishes.fullHeight);
  let floor = 0;
  if (wishes.halfHeight) {
    const seen = kind === "fit" ? Math.max(last.floor, height) : last.floor;
    floor = Math.min(Math.max(heights.half, seen), heights.partial);
  }
  let opening: number | null = null;
  if (kind === "two") {
    const read =
      touched && last.opening !== null ? null : openingOf(sheet, heights, floor || heights.half);
    opening = read ?? last.opening;
  }
  return { kind, opening, floor };
}

const same = (a: SheetMeasure, b: SheetMeasure): boolean =>
  a.kind === b.kind && a.opening === b.opening && a.floor === b.floor;

/**
 * Which heights the sheet has (`sheetKind`), its opening height and its floor, read from the page (US-QS-15): it is
 * measured when the sheet opens, when the window changes (a rotation, the keyboard, a larger text size) and whenever the
 * sheet, its header or what its body holds changes size or content, one frame later so a burst of changes is one
 * measurement.
 */
export function useSheetMeasure(
  parts: { [K in keyof Parts]: Parts[K] | null },
  heights: Heights,
  open: boolean,
  wishes: Wishes,
): SheetMeasure {
  const { halfHeight, fullHeight } = wishes;
  const [state, setState] = React.useState<SheetMeasure>(() => ({
    kind: "fit",
    opening: null,
    floor: halfHeight ? heights.half : 0,
  }));
  const { sheet, header, body } = parts;
  React.useLayoutEffect(() => {
    if (!open || !sheet || !header || !body) return;
    // What one opening of the sheet has seen; a new opening or a new window starts again.
    let last: SheetMeasure = { kind: "fit", opening: null, floor: 0 };
    let touched = false;
    const measure = () => {
      last = measureSheet(
        { sheet, header, body },
        heights,
        { halfHeight, fullHeight },
        { last, touched },
      );
      setState((before) => (same(before, last) ? before : last));
    };
    measure();
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const touch = () => (touched = true);
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(later) : null;
    [sheet, header, body].forEach((element) => resize?.observe(element));
    const mutation = new MutationObserver(later);
    mutation.observe(body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    // A picture that has loaded changes the height of what is around it without a change of the page's own nodes.
    body.addEventListener("load", later, true);
    body.addEventListener("pointerdown", touch, true);
    body.addEventListener("keydown", touch, true);
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      mutation.disconnect();
      body.removeEventListener("load", later, true);
      body.removeEventListener("pointerdown", touch, true);
      body.removeEventListener("keydown", touch, true);
    };
  }, [open, sheet, header, body, heights, halfHeight, fullHeight]);
  return state;
}
