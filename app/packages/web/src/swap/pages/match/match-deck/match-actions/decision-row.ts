/**
 * The class of the decision row (US-QS-14, US-QS-32, 17-discover): a toolbar pinned above the tab bar while the card scrolls
 * under it, in a tall window at every text size (owner decision 2026-12-04, SG-LIST-02). Below 30 rem of window height the
 * bars scroll with the page and the row scrolls with it. The row sticks on the bar's real height (`--bar-height`); its own
 * bottom padding (`py-2`) carries the focus ring room, so no card shows in the gap between the row and the bar (issue 2777).
 */
export function decisionRowClass(): string {
  return "z-10 border-t border-border bg-background py-2 tall-window:sticky tall-window:bottom-[var(--bar-height,0px)]";
}
