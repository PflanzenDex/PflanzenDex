// Public interface of the `catalog` module (ADR 0003): pages for the species catalog and its review.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const SpeciesPage = lazyPage(() =>
  import("./species-page/species-page").then((m) => ({ default: m.SpeciesPage })),
);
export const ReviewPage = lazyPage(() =>
  import("./review/review-page/review-page").then((m) => ({ default: m.ReviewPage })),
);
// The merge of two cultivar entries, a page below the Prüfliste (US-VAR-03).
export const MergeEntriesPage = lazyPage(() =>
  import("./review/merge-entries/merge-entries-page/merge-entries-page").then((m) => ({
    default: m.MergeEntriesPage,
  })),
);
// One review case is a page of its own below the list (US-BES-10, HIG: not a sheet).
export const ReviewCasePage = lazyPage(() =>
  import("./review/review-case/review-case").then((m) => ({ default: m.ReviewCasePage })),
);
// The app finds the species of a bought wish (US-WUN-05); the calls load when the way is used (DS-08).
export const searchSpecies = async (
  ...args: Parameters<typeof import("./species-api").searchSpecies>
) => (await import("./species-api")).searchSpecies(...args);
export const loadSpecies = async (
  ...args: Parameters<typeof import("./species-api").loadSpecies>
) => (await import("./species-api")).loadSpecies(...args);
// The difficulty words of the catalog, the same as the comparison and the search read them (US-QS-32).
export { DIFFICULTY } from "./shared/difficulty/difficulty";
// What the app adds to the species page from other modules (US-POK-09, US-BES-09).
export type { SpeciesParts } from "./profile-view/species-parts";
// The species profile's skeleton and the column of its page: the route's fallback of the profile is in the app's route fallbacks,
// which compose the page header with them (US-QS-14, issue 1727, issue 2243). The barrel loads no layer frame (DS-42).
export { ProfileSkeleton } from "./profile-view/profile-view.skeleton";
export { PROFILE_PAGE } from "./profile-view/profile-card";
