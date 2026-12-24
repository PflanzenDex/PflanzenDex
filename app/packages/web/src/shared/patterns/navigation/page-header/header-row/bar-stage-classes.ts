import { barRow } from "../../nav-item";
import { BAR_ROW_ONE, BAR_TITLE, BAR_TITLE_ONE, barTitleClass } from "./bar-classes";
import { BAR_STAGE, type BarStage } from "./bar-stage";

/** Two lines at most, the last step before the row may wrap: two lines of 17 px at this leading are 39 px, the row is 44 px. */
const BAR_TITLE_TWO = `${BAR_TITLE} line-clamp-2 leading-[1.15]`;

/** The row of the bar at a stage: one line that does not wrap, until the last stage lets it wrap again (FX-44). */
export const barRowClass = (stage: BarStage): string =>
  stage < BAR_STAGE.grow ? BAR_ROW_ONE : barRow;

/** The title of the bar at a stage: one line, two lines, and at the last stage the wrapping title of old. */
export function barHeadingClass(stage: BarStage, hasActions: boolean): string {
  if (stage === BAR_STAGE.grow) return barTitleClass(hasActions);
  return stage < BAR_STAGE.wrap ? BAR_TITLE_ONE : BAR_TITLE_TWO;
}
