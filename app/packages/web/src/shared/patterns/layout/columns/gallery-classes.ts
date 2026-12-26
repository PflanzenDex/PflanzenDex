// The grid of a gallery of small tiles (US-QS-32, SG-SHAPE-07, issue 1855): the class of a `ScrollEntries` list, which
// takes no `Columns` around it, and of the skeleton of that list. As many columns of 138 px or more as fit, so two on a
// phone of 320 or 360 px, with 12 px between two tiles. 138 px is the floor of a picture (120 px, one-screen gate) with the
// 8 px and the edge of the tile on both sides; a narrower tile would break the floor. The tiles of one line are equally high.
export const GALLERY_LIST =
  "m-0 grid min-w-0 list-none grid-cols-[repeat(auto-fill,minmax(8.625rem,1fr))] items-stretch gap-3 p-0 [&>li>div]:h-full";

/** The box of one tile and of its skeleton: the card colour and 8 px to its content; its edge stays in forced colors. */
export const GALLERY_TILE =
  "block h-full min-w-0 rounded-card border border-transparent bg-card p-2 text-left text-card-foreground forced-colors:border-[CanvasText]";
