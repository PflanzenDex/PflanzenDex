// The classes of the flat groups of rows (US-QS-32, SG-SHAPE-03, FX-35, FX-06): one rounded group on the card colour with no
// shadow and no group inside a group (SG-SHAPE-06). The group keeps its boundary in forced colors.
//
// On a surface that is a card already (a sheet, a dialog, the card pane: `FLAT_GROUPS`, the variant `flat` of tokens.css) a
// group has no surface and no frame of its own: its rows and hairlines stand on the edge of the text around it (issues 3239,
// 3247). The frame is `not-flat:`, the edge `flat:`; in forced colors the hairlines of a flat group are drawn in the text colour.
//
// Every class is written out: Tailwind builds only the classes it finds in a file.
//
// Only what the skeletons draw at start is here (`GROUP`, `HAIRLINE`, `OBJECT_GROUP` and the boxes of an object row); the
// classes of the rows and of the other lists are in `row-classes.ts`, so they load with the pages that use them.
//
// A group of a scrolling list (`ScrollEntries`, `flex-1` in fit mode) is a transparent list that stretches to
// the height the frame leaves: the card and the rounded corners move onto its rows. The first row is rounded at the top, the last
// one at the bottom, and a hairline separates two rows. A short list ends after its last row; the list itself stays as tall as
// the page allows, so the list still takes the room it has (issue 1413).

export const GROUP =
  "m-0 flex list-none flex-col not-flat:overflow-hidden not-flat:rounded-card not-flat:border border-transparent bg-card p-0 text-card-foreground forced-colors:border-[CanvasText] flat:[&>*]:px-0 flat:[&>*>*]:px-0";

/** The HAIRLINE between two rows of a group, from the text's left edge to the right edge (SG-SHAPE-07). */
export const HAIRLINE =
  "relative before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-border before:content-[''] first:before:hidden flat:before:inset-x-0 flat:forced-colors:before:bg-[CanvasText]";

/** The scrolling list: transparent, no gap, and no `flex-none`, so the `flex-1` of a fitting list stays (issue 1413). */
const ENTRY_LIST = "m-0 flex list-none flex-col gap-0 p-0 text-card-foreground";

/**
 * The rows of a scrolling list carry the group's look: each row is a card-coloured piece that clips its hover colour to the
 * corners; the first row is rounded at the top, the last at the bottom. The forced-colors boundary runs left and right on
 * every row, and at the top of the first and the bottom of the last, so the group keeps its edge.
 */
const ROWS_OF_GROUP =
  "[&>li]:relative not-flat:[&>li]:overflow-hidden [&>li]:bg-card [&>li]:text-card-foreground not-flat:[&>li]:border-x [&>li]:border-transparent [&>li]:forced-colors:border-x-[CanvasText] not-flat:[&>li:first-child]:rounded-t-card not-flat:[&>li:first-child]:border-t [&>li:first-child]:forced-colors:border-t-[CanvasText] not-flat:[&>li:last-child]:rounded-b-card not-flat:[&>li:last-child]:border-b [&>li:last-child]:forced-colors:border-b-[CanvasText] flat:[&>*]:px-0 flat:[&>*>*]:px-0";

/**
 * The hairline between two rows of a scrolling list: the before pseudo-element of every row after the first. The child
 * selectors draw it on the rows the list holds, so a list needs no class per row. Each kind of row adds its left and right.
 */
const HAIRLINE_ON_ROWS =
  "[&>li+li]:before:absolute [&>li+li]:before:top-0 [&>li+li]:before:h-px [&>li+li]:before:bg-border [&>li+li]:before:content-[''] flat:[&>li+li]:before:inset-x-0 flat:forced-colors:[&>li+li]:before:bg-[CanvasText]";

/**
 * A group of a scrolling list: the transparent list, the card on its rows and the hairline between them. Each kind of row adds
 * where the hairline starts and ends.
 */
export const ENTRY_GROUP = `${ENTRY_LIST} ${ROWS_OF_GROUP} ${HAIRLINE_ON_ROWS}`;

/**
 * One group of object rows (SG-LIST-03): a plant list with the card on its rows and a hairline between them. The hairline starts
 * after the 56 px thumbnail (8 + 56 + 8 px), so the title lines up with it.
 */
export const OBJECT_GROUP = `${ENTRY_GROUP} [&>li+li]:before:left-[72px] [&>li+li]:before:right-2 flat:[&>li+li]:before:left-[64px]`;

/** The text part of an object row: the 56 px thumbnail and 10 rem, so at 390 px a meta line keeps its words beside a short button and a longer one moves below. */
export const OBJECT_TEXT = "grow basis-[calc(56px_+_10rem)]";
/** An action beside a row: it keeps its size and sits at the trailing edge of its own line when the row wraps. */
export const ROW_ACTION = "ml-auto max-w-full shrink-0";

/**
 * The boxes of an object row (US-QS-32, issue 2322, SG-LIST-03): the row wraps when the text and the action do not fit beside
 * each other, and the action then moves below the text on a line of its own. The text part keeps at least its basis, given in
 * rem so it grows with the text size: a name keeps two lines beside the action. The skeleton of a list draws the same boxes,
 * so a loading row is as tall as the loaded one (DS-52, US-QS-14).
 */
export const OBJECT_BOX = "flex min-w-0 flex-wrap items-stretch text-card-foreground";
export const OBJECT_TEXT_BOX = `flex min-w-0 ${OBJECT_TEXT}`;
export const OBJECT_ACTION_BOX = `flex items-center py-1 pr-3 flat:pl-2 flat:pr-0 ${ROW_ACTION}`;
