import { barTitle } from "../../nav-item";

/**
 * The classes of the row and the title in the top bar (US-QS-15, SG-HEAD-04, issue 3067). The bar is one row of 45 px: the row
 * does not wrap, and the title may shrink to nothing (`min-w-0`) because the row yields before it does (`useBarFit`). A word is
 * never broken inside (`hyphens-manual`, `[overflow-wrap:normal]`; issues 1230, 2231). `HeaderRow` and the loading `PageTitle` draw
 * the same classes, so the row does not change when the page replaces the title. This file is part of the first load (the loading
 * `PageTitle`, the large title): the classes only `HeaderRow` needs are in `bar-stage-classes.ts` (DS-08).
 */
export const BAR_ROW_ONE = "flex min-h-[44px] w-full min-w-0 flex-nowrap items-center gap-2";
export const KEEP_WORD = "hyphens-manual"; // a hyphenation point would lower the minimum to a syllable: "Samm-lung" (issue 2231)
export const BAR_TITLE = `min-w-0 flex-1 [overflow-wrap:normal] ${KEEP_WORD} text-base font-semibold`;
/** One line, Headline (17 px semibold); `overflow-hidden` lets the fit see a title that is wider than its box. */
export const BAR_TITLE_ONE = `${BAR_TITLE} overflow-hidden whitespace-nowrap`;

/**
 * The title in the bar beside an action at the last stage: at least its longest word, as in the content (issue 1230). Shrinking
 * it to zero made the bar 616 px tall at 200 % text (the title wrapped letter by letter), and the page grew past the window (FX-44).
 */
const BAR_TITLE_WITH_ACTION = `min-w-min flex-1 [overflow-wrap:normal] ${KEEP_WORD} text-base font-semibold`;
/** The title in the bar: Headline (17 px semibold) without an action (`barTitle`, nav-item), with one the longer variant. */
export const barTitleClass = (hasAction: boolean): string =>
  hasAction ? BAR_TITLE_WITH_ACTION : barTitle;
