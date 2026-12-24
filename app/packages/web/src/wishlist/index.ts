// Public interface of the `wishlist` module (ADR 0003): the page with the prioritized candidates.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const WishlistPage = lazyPage(() =>
  import("./wishlist-page/wishlist-page").then((m) => ({ default: m.WishlistPage })),
);
// The app wires the way from a bought wish to its specimen (US-WUN-05); the parts load when the way is used, so the
// entry bundle stays small (DS-08).
export const PathNotes = lazyPage(() =>
  import("./actions/actions").then((m) => ({ default: m.PathNotes })),
);
export const WishNote = lazyPage(() =>
  import("./actions/actions").then((m) => ({ default: m.WishNote })),
);
export const linkWishSpecimen = async (
  ...args: Parameters<typeof import("./wishlist-api").linkWishSpecimen>
) => (await import("./wishlist-api")).linkWishSpecimen(...args);
export type { PathNotice, WishOnTheWay, WishToPlant } from "./actions/actions";
// The skeleton of the wishlist mode, the mode's skeleton on "Sammlung" (US-QS-14, issue 1727).
export { WishlistPageSkeleton } from "./wishlist-page/wishlist-page.skeleton";
// The species page records a wish and reads the open ones (issue 1873); the calls load with their first use (DS-08).
export const createWish = async (...args: Parameters<typeof import("./wishlist-api").createWish>) =>
  (await import("./wishlist-api")).createWish(...args);
export const loadCandidates = async (
  ...args: Parameters<typeof import("./wishlist-api").loadCandidates>
) => (await import("./wishlist-api")).loadCandidates(...args);
export type { WishInput } from "./wishlist-api";
