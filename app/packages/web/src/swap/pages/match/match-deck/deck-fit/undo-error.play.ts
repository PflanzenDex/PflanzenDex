import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle } from "@/shared/testing/story-frame/table-measure";
import { ROW_HEIGHT } from "@/shared/patterns/elements/swipe-card/decision-row/decision-row.measure";
import table from "../../../../swap.de.json";
import { CARD, TOLERANCE } from "./deck-fit.play";

const t = texts(table);

/**
 * The refusal of an undone Yes (US-TAU-06, US-TAU-02, issue 3238, P-10): the refusal card lies on the next card and is exactly
 * as high as it, so nothing moves and nothing lies over the card that follows; its words are in the window with nothing over
 * them, at the top and at the end of the page. The decision row keeps its height and has "Weiter" alone, so nothing decides
 * the covered card.
 */
export async function judgeUndoError(canvas: HTMLElement): Promise<void> {
  const first = must(canvas.querySelector(CARD), "the card of the deck");
  if (!hasLayout(first)) return;
  const yes = must(
    canvas.querySelector<HTMLButtonElement>(`button[aria-label^="${t("stamp.yes")}:"]`),
    `the button ${t("stamp.yes")}`,
  );
  yes.click();
  const undo = () => canvas.querySelector<HTMLButtonElement>("[data-result-line] button");
  await waitUntil(() => undo() !== null, "the button Rückgängig");
  must(undo(), "the button Rückgängig").click();
  await waitUntil(() => canvas.querySelector('[role="alert"]') !== null, "the refusal card");
  const refusal = must(canvas.querySelector('[role="alert"]'), "the refusal card");
  const words = must(refusal.querySelector("p"), "the words of the refusal card");
  // The next card by now: it stays in its place, under the refusal card.
  const covered = must(canvas.querySelector(CARD), "the covered card");
  const row = must(canvas.querySelector("[data-decision-row]"), "the decision row");
  const count = row.querySelectorAll("button").length;
  check(count === 1, `the decision row has one button under a refusal, not ${count}`);
  await settle();
  for (const top of [0, document.documentElement.scrollHeight]) {
    window.scrollTo(0, top);
    await settle();
    const [box, under] = [boxOf(refusal), boxOf(covered)];
    check(
      Math.abs(box.top - under.top) <= TOLERANCE &&
        Math.abs(box.bottom - under.bottom) <= TOLERANCE,
      `the refusal card is as high as the card at scroll ${top}: it spans ${box.top} to ${box.bottom} px, the card ${under.top} to ${under.bottom} px`,
    );
    const text = boxOf(words);
    check(
      text.top >= 0 && text.bottom <= window.innerHeight,
      `the words are in the window at scroll ${top}: they span ${text.top} to ${text.bottom} px of ${window.innerHeight} px`,
    );
    const hit = document.elementFromPoint(
      (text.left + text.right) / 2,
      (text.top + text.bottom) / 2,
    );
    check(hit !== null && refusal.contains(hit), `the words are covered at scroll ${top}`);
    const height = boxOf(row).bottom - boxOf(row).top;
    check(
      Math.abs(height - ROW_HEIGHT) <= TOLERANCE,
      `the refusal takes no height of the decision row at scroll ${top}: it is ${height} px high, not ${ROW_HEIGHT} px`,
    );
  }
  window.scrollTo(0, 0);
}
