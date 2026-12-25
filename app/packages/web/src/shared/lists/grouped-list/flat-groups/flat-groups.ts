/**
 * Spread on a surface that is a card already: a sheet, a dialog and the card pane of a tablet (SG-SHAPE-06, issues 3239 and
 * 3247). The groups of rows under it have no surface and no frame of their own, and their rows stand on the edge of the text
 * around them; the classes of `group-classes.ts` and the variant `flat` of `tokens.css` draw it. Set it on the shared surface,
 * never on one page.
 */
export const FLAT_GROUPS = { "data-flat-groups": "" } as const;
