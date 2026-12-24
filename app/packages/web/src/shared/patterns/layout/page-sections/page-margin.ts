/**
 * The margin of a page around its content (DS-21): 16 px at the sides and above, 24 px from `md`, 40 px at the sides from `xl`.
 * Written once for both sides of the edge, so that what stands above the content in the same column ends where the content ends.
 */
export const PAGE_MARGIN = {
  /** Inside the box that holds the content (`main`). */
  inside: "px-4 pt-4 md:px-6 md:pt-6 xl:px-10",
  /** Around a box that stands above that one (the offline note at the top of the content). */
  around: "mx-4 mt-4 md:mx-6 md:mt-6 xl:mx-10",
} as const;
