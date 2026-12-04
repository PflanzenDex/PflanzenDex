/**
 * The class of the decision row (US-QS-14, US-QS-32, 17-discover): a toolbar pinned above the tab bar while the card scrolls
 * under it, in a tall window at every text size (owner decision 2026-12-04, SG-LIST-02). Below 30 rem of window height the
 * bars scroll with the page and the row scrolls with it. The room of the bar is the offset (`--bar-clearance`), so the row
 * never lies under the bar.
 */
export function decisionRowClass(): string {
  return "z-10 border-t border-border bg-background py-2 tall-window:sticky tall-window:bottom-[var(--bar-clearance,0px)]";
}
