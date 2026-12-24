/**
 * The card of a page in the side pane (US-QS-32, DS-59, SG-HEAD-02): no padding of its own, because its two parts keep their
 * own, the title bar and the region under it. The card clips what is inside, so only the region scrolls and the bar never
 * leaves the top. Every page in the pane has this shape: the species page, its skeleton and the card pages.
 */
export const PANE_CARD =
  "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground";

/**
 * The title bar of a page in the pane (SG-HEAD-04, DS-59): the way back and the name, as the one heading of the page. It is
 * the first part of the column and has no scroll of its own, so it needs no sticky or fixed position. `px-4` puts the chevron
 * glyph (8 px inside its 44 px target) on the 24 px edge of the content below.
 */
export const PANE_BAR = "shrink-0 border-b border-border px-4 py-2";

/**
 * The region under the bar: the one scroll view of the pane (SG-LIST-02, DS-61). Its children keep their height. A page makes
 * it a `PaneRegion`, which scrolls when they do not fit and carries the marker; a skeleton clips it.
 */
export const PANE_BODY = "flex min-h-0 min-w-0 flex-1 flex-col px-6 pb-6 pt-4";
