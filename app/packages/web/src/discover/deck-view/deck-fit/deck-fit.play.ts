import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle, type Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../discover.de.json";
import { judgeRoomToButtons, judgeUndoButton, TOLERANCE } from "./deck-fit.measure";

const t = texts(table);

// What the play of the result line of the Entdecken deck judges (US-ENT-04, US-QS-15, SG-TOUCH-01, F-0231): after a "Wünschen" the
// line stands under the card, the result keeps the line's reserved room (so nothing below it moves), and its "Rückgängig" is a 44 px target that is the topmost element at
// its centre. The page is one scroll view (US-QS-32): at 200 % text the row is pinned above the tab bar and may cover the lower card
// (owner decision 2026-12-04), so the play checks that the row keeps its place in the window instead of its flow position.
// It reads the real layout; jsdom has none, so the play returns before its first measure there.

export type TextSize = "normal" | "large";

/** The font size of the card at 200 % text: the root size is twice the normal 16 px (the card has no size container, issue 2777). */
const LARGE_FONT_PX = 24;

const heightOf = (box: Box) => box.bottom - box.top;

/** The card in front: the one that is not hidden from assistive technology (the card underneath is `aria-hidden`). */
const frontCard = (canvas: HTMLElement) =>
  must(
    Array.from(canvas.querySelectorAll("article")).find((a) => !a.closest("[aria-hidden='true']")),
    "the card in front",
  );

/**
 * Waits until the deck follows the text size a play judges: the card's text takes the root font size, which is 32 px at 200 %
 * text and 16 px at the normal size (a few frames after it is set, issue 2617).
 */
async function waitForTextSize(canvas: HTMLElement, size: TextSize): Promise<void> {
  const card = frontCard(canvas);
  await waitUntil(
    () => parseFloat(getComputedStyle(card).fontSize) >= LARGE_FONT_PX === (size === "large"),
    `the deck follows the ${size} text size`,
  );
}

/**
 * Decides the first card with "Wünschen" and judges the result line: the decision row keeps its place in the window (it does not
 * jump when the result comes), the line stands under the card, and its button is whole, 44 px and on top. At the normal size the
 * line also lies above the row, the hit area of "Rückgängig" keeps 8 px from the decision buttons (SG-TOUCH-01) and the frame does
 * not scroll. The decision row moves only as far as the card above it changes its height, whatever the length of the name: the
 * result adds nothing to it (SG-FEED-05, issue 2769 item 3). `width` is the width of the phone the story asks for (360 or 393 px);
 * the play fails when the page frame has another one.
 */
export async function judgeResultLine(
  canvas: HTMLElement,
  size: TextSize,
  options: { width?: number } = {},
): Promise<void> {
  const first = frontCard(canvas);
  if (!hasLayout(first)) return;
  if (options.width !== undefined) judgeFrameWidth(canvas, options.width);
  await waitForTextSize(canvas, size);
  await settle();
  const wish = must(
    Array.from(canvas.querySelectorAll("button")).find((b) => b.textContent === t("deck.yes")),
    "the button Wünschen",
  );
  const row = must(wish.parentElement?.parentElement, "the row of decision buttons");
  // The result line keeps its reserved room (SG-FEED-05): its box is no higher with the result than without it, so nothing below
  // it moves. The card in front changes with the decision (the next card may be taller), so the row is not compared across cards:
  // at normal text the row moves with that card in the flow, at 200 % text it is pinned above the tab bar.
  const lineBefore = boxOf(must(canvas.querySelector("[data-decision-line]"), "the result line"));
  const rowTopBefore = boxOf(row).top;
  const cardBefore = heightOf(boxOf(first));
  wish.click();
  const undo = await waitForUndo(canvas);
  await settle();
  const line = must(canvas.querySelector("[data-decision-line]"), "the result line");
  const [lineBox, rowBox] = [boxOf(line), boxOf(row)];
  // At 200 % text the row is pinned above the tab bar and may cover the lower part of the line (owner decision 2026-12-04): there the
  // play keeps the row's place in the window; the line's room is judged at the normal size only.
  if (size === "large")
    check(
      Math.abs(rowBox.top - rowTopBefore) <= TOLERANCE,
      `the pinned decision row does not move: it starts at ${rowTopBefore} px before the result and at ${rowBox.top} px with it (text ${size})`,
    );
  if (size === "normal") {
    judgeRowFollowsCard(canvas, { card: cardBefore, row: rowTopBefore }, rowBox.top);
    check(
      heightOf(lineBox) <= heightOf(lineBefore) + TOLERANCE,
      `the result line moves nothing: it is ${heightOf(lineBefore)} px high without the result and ${heightOf(lineBox)} px with it (text ${size})`,
    );
    // The line lies under the stack above it and above the row.
    const above = line.previousElementSibling;
    check(
      above === null || lineBox.top >= boxOf(above).bottom - TOLERANCE,
      `the line is under the card: it starts at ${lineBox.top} px, the stack above it ends at ${above ? boxOf(above).bottom : 0} px (text ${size})`,
    );
    check(
      lineBox.bottom <= rowBox.top + TOLERANCE,
      `the line is above the decision row: it ends at ${lineBox.bottom} px, the row starts at ${rowBox.top} px (text ${size})`,
    );
  }
  // Scrolled to the middle of the frame, not to its edge: the ring of a button that sits flush with the edge is cut by the edge of every scroll box.
  undo.scrollIntoView({ block: "center" });
  judgeUndoButton(undo, boxOf(undo), size);
  // The row is pinned over the line at 200 % text (owner decision 2026-12-04), so the room to the buttons is judged at the normal size.
  if (size === "normal") judgeRoomToButtons(boxOf(undo), row, size);
  // The page is the one scroll view (US-QS-32, DS-58): the deck is no box of its own that scrolls at the normal size.
  if (size === "normal")
    check(
      frontCard(canvas).closest("[data-scroll-region]") === null,
      "the deck is no scroll region: the page scrolls as one view (DS-61)",
    );
}

/**
 * A story that names its width must run at it: the page frame has the width of the phone, whatever the window is (the conformance
 * opens every story in a window of 360 px), so a story that forgot its width would pass a measure at the wrong size.
 */
function judgeFrameWidth(canvas: HTMLElement, width: number): void {
  const box = boxOf(must(canvas.querySelector("[data-page-frame]"), "the page frame"));
  check(
    Math.abs(box.right - box.left - width) <= TOLERANCE,
    `the story runs at ${width} px wide, the page frame is ${box.right - box.left} px wide`,
  );
}

/**
 * The decision row moves with the card above it in the flow and with nothing else: the result line adds no height of its own, so
 * the row's move equals the change of the card's height (a longer name may wrap the next card on another line, issue 2769 item 3).
 */
function judgeRowFollowsCard(
  canvas: HTMLElement,
  before: { card: number; row: number },
  rowTop: number,
): void {
  const cardAfter = heightOf(boxOf(frontCard(canvas)));
  check(
    Math.abs(rowTop - before.row - (cardAfter - before.card)) <= TOLERANCE,
    `the decision row moves only with the card: the card is ${before.card} px high before the decision and ${cardAfter} px after it, the row starts at ${before.row} px and then at ${rowTop} px (text normal)`,
  );
}

/** Waits for the button of the result line: the card has left and the decision is saved. */
async function waitForUndo(canvas: HTMLElement): Promise<HTMLButtonElement> {
  await waitUntil(
    () => canvas.querySelector("[data-decision-line] button") !== null,
    "the result line shows Rückgängig",
    4000,
  );
  return must(
    canvas.querySelector<HTMLButtonElement>("[data-decision-line] button"),
    "the button Rückgängig",
  );
}
