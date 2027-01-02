import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle } from "@/shared/testing/story-frame/table-measure";
import {
  judgeCardAboveRow,
  judgeFrameWidth,
  judgeNoScroll,
  judgeNothingOverCard,
  judgeRowUnderCard,
} from "@/shared/patterns/elements/swipe-card/decision-row/decision-row.measure";
import table from "../../../../swap.de.json";
import { CARD, partsOf, TOLERANCE, waitForTextSize } from "./deck-fit.play";

const t = texts(table);

// What the plays of the match deck judge on a phone (US-QS-15, US-TAU-01, issue 3316): the page does not scroll, before and
// after an answer, also with the gesture note and with the refusal card, and nothing lies over the card in front. They read the
// real layout; jsdom has none, so the plays return before their first measure there.

/** The whole fit of the card in front and its buttons on a phone (`when` names the state). */
function judgeFit(canvas: HTMLElement, when: string): void {
  const { card, row } = partsOf(canvas);
  judgeNoScroll(when);
  judgeCardAboveRow(card, row);
  judgeRowUnderCard(card, row, when);
  judgeNothingOverCard(card, when);
}

/** Waits for the card and returns whether there is a layout to judge; a story that names its width runs at it. */
async function ready(canvas: HTMLElement, width: number | undefined): Promise<boolean> {
  const first = must(canvas.querySelector(CARD), "the card of the deck");
  if (!hasLayout(first)) return false;
  if (width !== undefined) judgeFrameWidth(canvas, width);
  await waitForTextSize(canvas, "normal");
  await settle();
  return true;
}

const yesButton = (canvas: HTMLElement) =>
  partsOf(canvas).buttons.find(({ label }) => label === t("stamp.yes"))?.element as HTMLElement;

/** Judges the fit of the first card, answers it with "Anfragen" and judges the fit of the next one (US-TAU-01, issue 3316). */
export async function judgeDeckFits(
  canvas: HTMLElement,
  options: { width?: number } = {},
): Promise<void> {
  if (!(await ready(canvas, options.width))) return;
  judgeFit(canvas, "before an answer");
  const title = () => canvas.querySelector("#match-title")?.textContent;
  const before = title();
  yesButton(canvas).click();
  await waitUntil(() => title() !== before, "the next card is in front", 4000);
  await settle();
  judgeFit(canvas, "after an answer");
}

/** A refused answer lies on the card as its own card: the page does not scroll with it either, and "Weiter" stays below. */
export async function judgeRefusalFits(
  canvas: HTMLElement,
  options: { width?: number } = {},
): Promise<void> {
  if (!(await ready(canvas, options.width))) return;
  yesButton(canvas).click();
  await waitUntil(() => canvas.querySelector("[role='alert']") !== null, "the refusal card", 4000);
  await settle();
  judgeNoScroll("with the refusal card");
  const alert = must(canvas.querySelector("[role='alert']"), "the reason of the refusal");
  const row = must(canvas.querySelector("[data-decision-row]"), "the row of decision buttons");
  check(
    boxOf(alert).bottom <= boxOf(row).top + TOLERANCE,
    "the reason of the refusal stands above the button 'Weiter'",
  );
}
