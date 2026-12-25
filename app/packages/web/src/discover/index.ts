// Public interface of the module `discover` (ADR 0003): the page with the suggestions as cards (US-ENT-01).
// The lazy pages sit in `lazy-pages.ts` and stay out of the start chunk (DS-08).
export { DiscoverPage, SuggestionCardPage } from "./lazy-pages";
// The skeleton of the suggestion card, the mode's skeleton on "Entdecken" (US-QS-14, issue 1697).
export { DiscoverPageSkeleton } from "./discover-page/discover-page.skeleton";
