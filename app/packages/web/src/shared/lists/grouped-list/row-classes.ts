// The classes of the rows of a group and of the lists whose pages load them (US-QS-32, SG-SHAPE-03, SG-LIST-03). What the
// skeletons draw at start is in `group-classes.ts`; keep this file out of the entry: no skeleton imports it.

import { ENTRY_GROUP } from "./group-classes";

/**
 * One group of rows with a round check at the leading edge (open treatments, US-QS-18): one rounded group on the card colour,
 * not a card per row (SG-SHAPE-03, SG-SHAPE-04). The row brings its own sides, 8 px before the check and 16 px after the text.
 * The hairline starts at the text: 8 px inside the group, the 44 px check and 8 px (SG-SHAPE-07, SG-SHAPE-08).
 */
export const CHECK_GROUP = `${ENTRY_GROUP} [&>li+li]:before:left-[60px] [&>li+li]:before:right-4 flat:[&>li+li]:before:left-[52px]`;

/**
 * One group of navigating or acting rows in a scrolling list (a task list, a list of zones or locations; FX-06, SG-SHAPE-03). Its rows
 * are `GroupedRow`s with `bare`, because the list wraps each one. The hairline starts at the text, 16 px (SG-SHAPE-07).
 */
export const ROW_GROUP = `${ENTRY_GROUP} [&>li+li]:before:inset-x-4`;

/**
 * The wrap of a row with an action beside its text (US-QS-32, issue 2322, SG-LIST-03): the row wraps when the text and the
 * action do not fit beside each other, and the action then moves below the text on a line of its own. The text part keeps at
 * least its basis, given in rem so it grows with the text size: a name keeps two lines beside the action.
 */
/** The text part of an object row: the 56 px thumbnail and 10 rem, so at 390 px a meta line keeps its words beside a short button and a longer one moves below. */
export const OBJECT_TEXT = "grow basis-[calc(56px_+_10rem)]";
/** The heading of a group with an action beside it: it keeps at least 8 rem, in rem so it grows with the text size (issue 2524). */
export const HEADING_TEXT = "grow basis-32";
/** An action beside a row: it keeps its size and sits at the trailing edge of its own line when the row wraps. */
export const ROW_ACTION = "ml-auto max-w-full shrink-0";
/** The boxes of an object row and of its loading shape, which is as tall as the loaded row (DS-52, US-QS-14). */
export const OBJECT_BOX = "flex min-w-0 flex-wrap items-stretch text-card-foreground";
export const OBJECT_TEXT_BOX = `flex min-w-0 ${OBJECT_TEXT}`;
export const OBJECT_ACTION_BOX = `flex items-center py-1 pr-3 flat:pl-2 flat:pr-0 ${ROW_ACTION}`;

/** A row's own box: at least 44 px high, 12 px above and below, 16 px at the sides (SG-SHAPE-07, SG-TOUCH-01). */
export const ROW =
  "flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-3 text-left text-base text-foreground flat:px-0";
/**
 * An object row (a plant, a species, a wish; SG-LIST-03) with a thumbnail: its sides and gaps are 8 px (rem steps, so they grow with the text),
 * which leaves the title the width it needs at 200 % text (US-QS-32). The row wraps: when the name keeps less than 96 px beside the
 * trailing element (a badge at 200 % text in a layer), the trailing element moves below the name (US-QS-15, QG-U8).
 */
const OBJECT_ROW = "flex-wrap gap-2 px-2 py-2";
/** Without a thumbnail the text of an object row starts 16 px inside the group, where its hairline starts (SG-SHAPE-08). */
export const objectRow = (leading: unknown) => (leading === undefined ? "flex-wrap" : OBJECT_ROW);
export const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
export const INTERACTIVE = `hover:bg-muted hover:text-foreground ${FOCUS}`;
/**
 * A row with a `value` is the size container of its own content (`@container`), so the width of the row decides where the value
 * stands (`RowContent`, issue 2302): it needs no container of the list around it.
 */
export const VALUE_ROW = "@container";

/**
 * The heading of a group that stays at the top of its scroll region while the group passes (SG-LIST-06): an opaque surface, so
 * the rows do not show through, and a rest position under the next group's heading. `group-data-[sticky=off]/sections` is the
 * region's switch (`useStickyFit`). On a page the heading sticks below the top bar (SG-LIST-02) and, from `lg`, below the
 * sticky title row (issue 2797): the shell writes both heights (`--header-clearance`, `--title-clearance`), 0 where there is none.
 */
export const STICKY = "sticky z-10 py-1 group-data-[sticky=off]/sections:static";
export const SURFACE = { page: "bg-background", layer: "bg-card" } as const;
/**
 * Where the heading sticks: a page below its bars, a layer at the top of its own region. `--header-clearance` is the top bar
 * and 8 px of room for a focus ring (the shell's `FOCUS_RING_ROOM`); a stuck heading touches the bar, or the rows show
 * in that room (issue 3276). Without a bar the variable is 0, so `max` keeps the heading at the top.
 */
export const TOP = {
  page: "top-[var(--title-clearance,0px)] tall-window:top-[calc(max(0px,var(--header-clearance,0px)-8px)+var(--title-clearance,0px))]",
  layer: "top-0",
} as const;
