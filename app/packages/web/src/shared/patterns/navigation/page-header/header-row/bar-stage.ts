/**
 * How far the row of the top bar has yielded (US-QS-15, SG-HEAD-04, issue 3067). The bar is one row of 45 px. When the title
 * does not fit on one line beside the way back and the actions, the row gives way in this order and stops at the first stage that fits:
 * 0 everything; 1 the parent's title beside the chevron is gone (the chevron alone, SG-HEAD-04); 2 the text action moved into the
 * "⋮" menu; 3 the title takes a second line (two lines at most, tight leading); 4 a word is wider than the whole title box (a large
 * text size): the row may wrap again, so that no action is out of reach (FX-44). The actions never wrap before stage 4.
 * The stages are a file of their own, so the loading `PageTitle` (part of the first load) does not pull in the measuring (DS-08).
 */
export const BAR_STAGE = { full: 0, chevron: 1, menu: 2, wrap: 3, grow: 4 } as const;
export type BarStage = (typeof BAR_STAGE)[keyof typeof BAR_STAGE];
