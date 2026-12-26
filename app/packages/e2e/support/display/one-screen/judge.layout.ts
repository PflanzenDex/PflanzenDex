// The layout rules of the one-screen gate (US-QS-15, QG-U8, issue 2645, from #2637): content boxes of the frame that lie over one
// another, and a box that is shorter than its content. Pure, no browser; fit.layout.ts measures the boxes. A display tolerance:
// loosening one of these values turns a red run green (US-QG-07).
import type { Content, Found, Layout } from "./judge.types";

/** Two content boxes intersect when they overlap by at least this many px in both directions ... */
export const OVERLAP_MIN_PX = 4;
/** ... and by at least this share of the smaller box (a line of text is a little higher than its leading, so neighbours touch). */
export const OVERLAP_MIN_SHARE = 0.25;
/** A box is shorter than its content when the content is higher by more than this (sub-pixel rounding, as in the frame rule). */
export const SHORT_MIN_PX = 1;
/** A finding is named for the first few boxes only; the rest is counted. */
const NAMED = 3;

/** Two content boxes of one scope that lie over one another. */
export type Overlap = { a: Content; b: Content; width: number; height: number; share: number };

const px = (n: number) => `${Math.round(n)} px`;
const area = (c: Content) => (c.right - c.left) * (c.bottom - c.top);

/**
 * The pairs of content boxes that intersect: both in the same scope (a bar, a layer or an absolutely placed box lies over the
 * page on purpose, so what it holds is compared with itself only), of different owners (the lines of one text node belong
 * together), and overlapping by `OVERLAP_MIN_PX` in both directions and `OVERLAP_MIN_SHARE` of the smaller box. The largest
 * overlap comes first.
 */
export function overlapsOf(contents: readonly Content[]): Overlap[] {
  const found: Overlap[] = [];
  contents.forEach((a, i) => {
    for (const b of contents.slice(i + 1)) {
      if (a.scope !== b.scope || a.owner === b.owner) continue;
      if (a.within.includes(b.owner) || b.within.includes(a.owner)) continue;
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (width < OVERLAP_MIN_PX || height < OVERLAP_MIN_PX) continue;
      const share = (width * height) / Math.min(area(a), area(b));
      if (share >= OVERLAP_MIN_SHARE) found.push({ a, b, width, height, share });
    }
  });
  return found.sort((x, y) => y.width * y.height - x.width * x.height);
}

/** The first few findings of a kind by name, then one line that counts the rest. */
function named<T>(items: readonly T[], text: (item: T) => string, what: string): Found[] {
  const found = items.slice(0, NAMED).map((item): Found => ["layout", text(item)]);
  if (items.length > NAMED)
    found.push(["layout", `layout: and ${items.length - NAMED} more ${what}`]);
  return found;
}

function overlapFound(contents: readonly Content[]): Found[] {
  return named(
    overlapsOf(contents),
    ({ a, b, width, height, share }) =>
      `layout: ${a.el} and ${b.el} lie over one another by ${px(width)} x ${px(height)} (${Math.round(share * 100)} % of the smaller box), content boxes of the frame do not intersect`,
    "overlaps",
  );
}

function shortFound(short: Layout["short"]): Found[] {
  return named(
    short.filter((s) => s.scroll > s.client + SHORT_MIN_PX),
    (s) =>
      `layout: ${s.el} is ${px(s.client)} high around ${px(s.scroll)} of content (${s.lowest} lies below it, over ${s.into}), a box is as high as its content unless it is a data-scroll-region`,
    "boxes shorter than their content",
  );
}

/** The layout failures of one measurement, as rule `layout`. A measurement without layout data is not judged. Pure. */
export function layoutFound(layout: Layout | undefined): Found[] {
  if (!layout) return [];
  return [...overlapFound(layout.contents), ...shortFound(layout.short)];
}
