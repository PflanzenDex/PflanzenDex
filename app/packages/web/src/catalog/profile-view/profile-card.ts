/**
 * The column of the species profile and of the catalog search on a page of its own (US-QS-15, SG-SHAPE-04, SG-SHAPE-06,
 * issue 3071): no card around it, so its groups stand at the page margin of the shell and no group is in a card. The page
 * and the skeleton of its route (issue 1727) share it, so the fallback has the page's size before the page is there. In the
 * side pane the profile is a pane card instead (`page-slot/pane-classes.ts`).
 */
export const PROFILE_PAGE = "flex min-h-0 min-w-0 flex-1 flex-col";
