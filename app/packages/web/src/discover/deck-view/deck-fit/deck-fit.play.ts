import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle } from "@/shared/testing/story-frame/table-measure";
import table from "../../discover.de.json";
import {
  judgeCardAboveRow,
  judgeFrameWidth,
  judgeNoScroll,
  judgeNothingOverCard,
  judgeRowUnderCard,
  TOLERANCE,
} from "@/shared/patterns/elements/swipe-card/decision-row/decision-row.measure";

const t = texts(table);

// What the plays of the Entdecken deck judge on a phone (US-ENT-01, issue 3316): the page does not scroll, before and after a
// decision and with the refusal card; the names and facts of the card stand above the row of decision buttons, the picture stays
// a 4:3 box at least 120 px wide, the row is 113 px high and 24 px under the card, and nothing lies over the card in front. It reads
// the real layout; jsdom has none, so the plays return before their first measure there.

/** The card in front: the one that is not hidden from assistive technology (the card underneath is `aria-hidden`). */
const frontCard = (canvas: HTMLElement) =>
  must(
    Array.from(canvas.querySelectorAll("article")).find((a) => !a.closest("[aria-hidden='true']")),
    "the card in front",
  );

const rowOf = (canvas: HTMLElement) =>
  must(canvas.querySelector("[data-decision-row]"), "the row of decision buttons");

/** Waits for the first card: the stack is read from the server. */
const waitForCard = (canvas: HTMLElement) =>
  waitUntil(() => canvas.querySelector("article") !== null, "the card in front", 4000);

const wishButton = (canvas: HTMLElement) =>
  must(
    Array.from(canvas.querySelectorAll("button")).find((b) => b.textContent === t("deck.yes")),
    "the button Wünschen",
  );

/** The whole fit of the card in front and its buttons (`when` names the state). */
function judgeFit(canvas: HTMLElement, when: string): void {
  const card = frontCard(canvas);
  const row = rowOf(canvas);
  judgeNoScroll(when);
  judgeCardAboveRow(card, row);
  judgeRowUnderCard(card, row, when);
  judgeNothingOverCard(card, when);
}

/** Waits for the card and returns whether there is a layout to judge. */
async function ready(canvas: HTMLElement, width: number | undefined): Promise<boolean> {
  await waitForCard(canvas);
  if (!hasLayout(frontCard(canvas))) return false;
  if (width !== undefined) judgeFrameWidth(canvas, width);
  await settle();
  return true;
}

/** Judges the fit of the first card, decides it with "Wünschen" and judges the fit of the next one. */
export async function judgeDeckFits(
  canvas: HTMLElement,
  options: { width?: number } = {},
): Promise<void> {
  if (!(await ready(canvas, options.width))) return;
  judgeFit(canvas, "before a decision");
  const title = () => frontCard(canvas).querySelector("h2")?.textContent;
  const before = title();
  wishButton(canvas).click();
  await waitUntil(() => title() !== before, "the next card is in front", 4000);
  await settle();
  judgeFit(canvas, "after a decision");
}

/** A refused decision lies on the card as its own card: the page does not scroll with it either, and "Weiter" stays below. */
export async function judgeRefusalFits(
  canvas: HTMLElement,
  options: { width?: number } = {},
): Promise<void> {
  if (!(await ready(canvas, options.width))) return;
  wishButton(canvas).click();
  await waitUntil(() => canvas.querySelector("[role='alert']") !== null, "the refusal card", 4000);
  await settle();
  judgeNoScroll("with the refusal card");
  const alert = must(canvas.querySelector("[role='alert']"), "the reason of the refusal");
  check(
    boxOf(alert).bottom <= boxOf(rowOf(canvas)).top + TOLERANCE,
    "the reason of the refusal stands above the button 'Weiter'",
  );
}
