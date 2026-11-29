// US-QS-12 · SG-SHAPE-02 · The classes of a row of the Konto index, in one place for the link rows, "Abmelden …" and the
// guide for Safari (issue 2692): a copy in each file let one of them keep the bar in forced colors.

/**
 * Forced colors paint a transparent border, so the 4 px bar (`border-l-4 border-transparent`) shows as a heavy curve at the
 * screen's edge. There a row has one whole border of 1 px in the button colour, the radius of a row and no bar.
 */
const FORCED_BOX =
  "forced-colors:rounded-xl forced-colors:border forced-colors:border-[color:ButtonText]";

/** A row without its hover and focus parts: the static guide for Safari uses it, the link rows and "Abmelden …" add the rest. */
export const ROW_BASE = `flex min-h-11 w-full items-center gap-3 rounded-lg border-l-4 border-transparent px-3 py-1 text-left text-base text-foreground ${FORCED_BOX}`;

/**
 * The ring lies inside the row: the list reaches the screen's edge, and a ring outside is cut there (WCAG 2.4.7, issue 2692).
 * In forced colors the outline of tokens.css takes its place, also inside the box.
 */
export const ROW = `${ROW_BASE} hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-0`;

/**
 * The rows bleed into the gutter by their bar and padding, so avatar and titles line up with the heading (issue 1099). In
 * forced colors the bar is a whole 1 px border: the list does not bleed, so no border box leaves the page, and its rows keep a
 * gap, so their borders do not touch.
 */
export const LIST =
  "-mx-[calc(0.75rem+4px)] my-0 flex list-none flex-col gap-0 p-0 forced-colors:mx-0 forced-colors:gap-1";

/** The current section: a bar, a fill and bold text; in forced colors a border of 2 px in Highlight, which is not colour alone. */
export const CURRENT =
  "border-primary bg-accent font-semibold text-accent-foreground hover:bg-accent forced-colors:border-2 forced-colors:border-[color:Highlight]";
