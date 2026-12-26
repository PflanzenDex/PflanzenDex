import { texts } from "@/shared/lib/text-rules/texts";
import table from "./sheet.de.json";

const t = texts(table);

/**
 * The heights of a bottom sheet (US-QS-15, owner decision 4 of 2026-11-21, issue 2412; owner answers 2026-11-21, issue 2415;
 * owner decisions of 2026-12-22, issue 3074). The maths of them is pure, so it is tested without a browser: which heights a
 * sheet has, where its opening height ends, where a drag ends and what an announcement says. The component side is
 * `sheet.height.ts`.
 *
 * - `fit`: the content, with its header, fits within 3/4 of the visible window: the sheet is as high as its content.
 * - `two`: the content is longer: the sheet has an opening height of at most 3/4 and full height; it opens at the first.
 * - `full`: the content is longer and title and actions do not fit within 3/4 (200 % text, an open keyboard): full height only.
 */
export type SheetKind = "fit" | "two" | "full";
export type Detent = "partial" | "full";
/** `half` is the least a sheet of `halfHeight` is high, `partial` the opening height of a long sheet, at most 3/4. */
export type Heights = { half: number; partial: number; full: number };
/** A control of the content, from its top to its bottom edge in px of the scrolled content. */
export type Span = { top: number; bottom: number };

/** The least height of a sheet that asks for half height, as a share of the visible window height (issue 2424). */
const HALF_SHARE = 0.5;
/** The most a long sheet is high when it opens, as a share of the visible window height (SG-SHEET-02, issue 3074). */
const OPENING_SHARE = 0.75;
/** The room below the last control in view at the opening height and at the lower edge of a sheet (SG-SHEET-02). */
const EDGE_ROOM = 16;
/**
 * A drag that ends lower than this share of the lowest height below it closes the sheet (starting value, assumption: the
 * 25 % that Vaul used for the drag of the whole sheet before the heights). A shorter drag brings the sheet back.
 */
const CLOSE_SHARE = 0.25;
/**
 * The body of a sheet shows at least this many root font sizes at its opening height (4 rem of content between the 2 rem of
 * its padding), else title and actions fill it and the sheet opens at full height (starting value, assumption).
 */
const MIN_BODY_REM = 6;
/** A content that is this many pixels longer than the sheet still counts as fitting: layout rounds to whole pixels. */
const TOLERANCE = 1;

/** The heights in px for a window `visible` px high, of which the top `top` px lie under the status bar. */
export function sheetHeights(visible: number, top: number): Heights {
  const full = Math.max(visible - top, 0);
  return {
    half: Math.min(Math.round(visible * HALF_SHARE), full),
    partial: Math.min(Math.round(visible * OPENING_SHARE), full),
    full,
  };
}

/**
 * The lower edge of the opening height, in px of the content, moved up from `edge` to the first place where no control lies
 * across it: each one is whole in view with 16 px below it, or out of view (SG-SHEET-02, issue 3074). Rows that touch each
 * other leave no such place, then the edge falls between two of them. Never above `lowest`: without a place down to there, the
 * edge stays.
 */
export function trimmedEdge(spans: readonly Span[], edge: number, lowest: number): number {
  for (const room of [EDGE_ROOM, 0]) {
    let at = edge;
    while (at >= lowest) {
      const cut = spans.filter((span) => span.top < at && at < span.bottom + room);
      if (cut.length === 0) return at;
      at = Math.min(...cut.map((span) => span.top));
    }
  }
  return edge;
}

/** What the sheet shows of itself, in px, at one moment (`sheet.measure.ts` reads it from the page). */
export type Measure = {
  /** The height of the sheet now. */
  height: number;
  /** How far the regions that the sheet bounds (its body, the region of a layer) overflow: what scrolls inside. */
  overflow: number;
  /** What stays in place of the sheet: the header (handle, title row with its bar, description) and the actions below the content. */
  chrome: number;
  /** The root font size, so a larger text size grows the minimum of the body with it. */
  rem: number;
};

/**
 * Which heights the sheet has. The content is as long as the sheet and what scrolls inside it; without overflow it is at
 * most as long as the sheet, so a sheet at its opening height with no overflow is a fitting sheet, and a sheet at full height
 * stays a sheet with two heights: its content cannot be told from the empty room below it. A sheet that opens at full height
 * (`keepTwo`, the forms) has two heights also while its content is short; at 200 % text, when title and actions fill the
 * opening height, it has one, full height, as any other.
 */
export function sheetKind(m: Measure, heights: Heights, keepTwo = false): SheetKind {
  const natural = m.overflow > TOLERANCE ? m.height + m.overflow : m.height;
  if (natural <= heights.partial + TOLERANCE && !keepTwo) return "fit";
  return m.chrome + MIN_BODY_REM * m.rem > heights.partial ? "full" : "two";
}

/** The nearer of the opening height and full height; the middle between them goes to full height. */
export function nearestDetent(height: number, heights: Heights): Detent {
  return height - heights.partial < heights.full - height ? "partial" : "full";
}

/** The heights a drag moves between: the lowest one the sheet keeps, and the highest one it grows to. */
export type DragBounds = { lowest: number; highest: number };

/** One frame of a drag: the sheet's height, and how far the whole sheet has slid down below its lowest height. */
export type DragFrame = { height: number; offset: number };

/**
 * One frame of a drag on the handle. `raw` is the height the finger asks for (the height at the start less the way it
 * went down). Between the lowest and the highest height only the height changes; below the lowest the sheet keeps it and
 * slides down, as a sheet does that is about to close.
 */
export function dragFrame(raw: number, bounds: DragBounds): DragFrame {
  if (raw >= bounds.lowest) return { height: Math.min(raw, bounds.highest), offset: 0 };
  return { height: bounds.lowest, offset: bounds.lowest - raw };
}

/** What a release does: close the sheet, or snap a sheet with two heights to one of them (`null`: no change of height). */
export type Release = { close: boolean; detent: Detent | null };

export function releaseOf(
  frame: DragFrame,
  heights: Heights,
  kind: SheetKind,
  lowest: number,
): Release {
  if (frame.offset > lowest * CLOSE_SHARE) return { close: true, detent: null };
  return { close: false, detent: kind === "two" ? nearestDetent(frame.height, heights) : null };
}

/** The text a screen reader hears after a change of height: the sheet's title and the new height ("Details, Vollbild"). */
export function announcement(title: string, detent: Detent): string {
  const height = t(detent === "full" ? "sheet.full" : "sheet.partial");
  return t("sheet.announce", { title, height });
}
