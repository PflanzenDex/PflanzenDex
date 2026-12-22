import { texts } from "@/shared/lib/text-rules/texts";
import {
  judgeLineOverCard,
  judgeRowUnderCard,
  judgeUndoButton,
  TOLERANCE,
} from "@/shared/patterns/elements/swipe-card/decision-row/decision-row.measure";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle } from "@/shared/testing/story-frame/table-measure";
import table from "../../../../swap.de.json";
import { CARD, waitForTextSize } from "./deck-fit.play";

const t = texts(table);

/** The gap of the column of the deck: between the notice above the card and the card. */
const COLUMN_GAP = 8;

/**
 * Where the card and the decision row stand in the page, read at the end of the page, where the row is not pinned (a tall window
 * pins it while the card is below the window); judges the row under the card there and goes back to the top.
 */
async function placeInPage(canvas: HTMLElement, row: Element, when: string) {
  window.scrollTo(0, document.documentElement.scrollHeight);
  await settle();
  const card = must(canvas.querySelector(CARD), "the card of the deck");
  judgeRowUnderCard(card, row, when);
  const place = { card: boxOf(card).top + window.scrollY, row: boxOf(row).top + window.scrollY };
  window.scrollTo(0, 0);
  await settle();
  return place;
}

/**
 * An answered card of the match deck at the normal text size (US-TAU-02, SG-FEED-05, issue 3072): "Angefragt · Rückgängig" after
 * "Anfragen", or "Rückgängig" after "Ablehnen", lies over the top of the next card and takes no room. The decision row keeps its
 * 113 px and its 24 px under the card, and "Rückgängig" is a 44 px target that nothing covers. After "Anfragen" nothing moves. After
 * "Ablehnen" the notice above the card ("Abgelehnt: …") pushes the card down by its own height, and the row goes with the card.
 * It reads the real layout; jsdom has none, so the play returns before it presses a button there.
 */
export async function judgeResultOverCard(
  canvas: HTMLElement,
  answer: "yes" | "no",
): Promise<void> {
  const first = must(canvas.querySelector(CARD), "the card of the deck");
  if (!hasLayout(first)) return;
  await waitForTextSize(canvas, "normal");
  await settle();
  const row = must(canvas.querySelector("[data-decision-row]"), "the row of decision buttons");
  const before = await placeInPage(canvas, row, "before the answer");
  const label = t(`stamp.${answer}`);
  must(
    canvas.querySelector<HTMLButtonElement>(`button[aria-label^="${label}:"]`),
    `the button ${label}`,
  ).click();
  const find = () =>
    Array.from(canvas.querySelectorAll("button")).find((b) => b.textContent === t("match.undo"));
  await waitUntil(() => find() !== undefined, "the button Rückgängig");
  await settle();
  const after = await placeInPage(canvas, row, "with the result");
  const notice = canvas.querySelector("p[role='status']");
  const room = notice ? boxOf(notice).bottom - boxOf(notice).top + COLUMN_GAP : 0;
  check(
    Math.abs(after.card - before.card - room) <= TOLERANCE,
    `the result takes no room: the card moves by the ${room} px of the notice above it, and it moves by ${after.card - before.card} px`,
  );
  check(
    Math.abs(after.row - before.row - room) <= TOLERANCE,
    `the result moves the row no further than the card: it moves by ${after.row - before.row} px, the card by ${room} px`,
  );
  const undo = must(find(), "the button Rückgängig");
  const card = must(canvas.querySelector(CARD), "the card of the deck");
  const line = undo.closest("[data-result-line]") ?? must(undo.parentElement, "the answer's line");
  judgeLineOverCard(card, line, "with the result");
  judgeUndoButton(undo, boxOf(undo), "normal");
}
