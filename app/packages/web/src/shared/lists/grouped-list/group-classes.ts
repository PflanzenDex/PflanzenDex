// The classes of the flat groups of rows (US-QS-32, SG-SHAPE-03, FX-35, FX-06): one rounded group on the card colour with no
// shadow and no group inside a group (SG-SHAPE-06). The group keeps its boundary in forced colors.
//
// On a surface that is a card already (a sheet, a dialog, the card pane: `FLAT_GROUPS`, the variant `flat` of tokens.css) a
// group has no surface and no frame of its own: its rows and hairlines stand on the edge of the text around it (issues 3239,
// 3247). The frame is `not-flat:`, the edge `flat:`; in forced colors the hairlines of a flat group are drawn in the text colour.
//
// Every class is written out: Tailwind builds only the classes it finds in a file.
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

/** The hairline of object rows starts after the 56 px thumbnail (8 + 56 + 8 px), so the title lines up with it. */
const OBJECT_HAIRLINE = `${HAIRLINE_ON_ROWS} [&>li+li]:before:left-[72px] [&>li+li]:before:right-2 flat:[&>li+li]:before:left-[64px]`;

/** The hairline of check rows starts at the text: 8 px inside the group, the 44 px check and 8 px (SG-SHAPE-07, SG-SHAPE-08). */
const CHECK_HAIRLINE = `${HAIRLINE_ON_ROWS} [&>li+li]:before:left-[60px] [&>li+li]:before:right-4 flat:[&>li+li]:before:left-[52px]`;

/** The hairline of settings and task rows starts at the text's left edge, 16 px (SG-SHAPE-07). */
const ROW_HAIRLINE = `${HAIRLINE_ON_ROWS} [&>li+li]:before:inset-x-4`;

/**
 * One group of rows with a round check at the leading edge (open treatments, US-QS-18): one rounded group on the card colour,
 * not a card per row (SG-SHAPE-03, SG-SHAPE-04). The row brings its own sides, 8 px before the check and 16 px after the text.
 */
export const CHECK_GROUP = `${ENTRY_LIST} ${ROWS_OF_GROUP} ${CHECK_HAIRLINE}`;

/** One group of object rows (SG-LIST-03): a plant list with the card on its rows and a hairline between them. */
export const OBJECT_GROUP = `${ENTRY_LIST} ${ROWS_OF_GROUP} ${OBJECT_HAIRLINE}`;

/**
 * One group of navigating or acting rows in a scrolling list (a task list, a list of zones or locations; FX-06, SG-SHAPE-03). Its rows
 * are `GroupedRow`s with `bare`, because the list wraps each one.
 */
export const ROW_GROUP = `${ENTRY_LIST} ${ROWS_OF_GROUP} ${ROW_HAIRLINE}`;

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
/** Where the heading sticks: a page below its bars, a layer at the top of its own region. */
export const TOP = {
  page: "top-[var(--title-clearance,0px)] tall-window:top-[calc(var(--header-clearance,0px)+var(--title-clearance,0px))]",
  layer: "top-0",
} as const;
