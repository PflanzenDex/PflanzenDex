/**
 * The column of the species profile and of the catalog search on a page of its own (US-QS-15, SG-SHAPE-04, SG-SHAPE-06,
 * issue 3071): no card around it, so its groups stand at the page margin of the shell and no group is in a card. The page
 * and the skeleton of its route (issue 1727) share it, so the fallback has the page's size before the page is there.
 */
export const PROFILE_PAGE = "flex min-h-0 min-w-0 flex-1 flex-col";

/**
 * The card of the profile in the side pane (US-QS-32, DS-59): no padding of its own, because its two parts keep their own, the
 * bar and the region under it. The card clips what is inside, so only the region scrolls and the bar never leaves the top.
 * The skeleton of the pane and of its route fallback share it with the page, so nothing moves when the profile arrives.
 */
export const PANE_CARD =
  "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground";

/**
 * The title bar of the profile in the pane (SG-HEAD-04, DS-59): the way back and the species name, as the one heading. It
 * is the first part of the column and has no scroll of its own, so it needs no sticky or fixed position. `px-4` puts the
 * chevron glyph (8 px inside its 44 px target) on the 24 px edge of the content below.
 */
export const PANE_BAR = "shrink-0 border-b border-border px-4 py-2";

/**
 * The region under the bar: the one scroll view of the pane (SG-LIST-02, DS-61). Its children keep their height. The
 * profile makes it a `PaneRegion`, which scrolls when they do not fit and carries the marker; the skeleton clips it.
 */
export const PANE_BODY = "flex min-h-0 min-w-0 flex-1 flex-col px-6 pb-6 pt-4";
