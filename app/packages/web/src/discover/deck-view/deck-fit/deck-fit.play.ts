import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle, type Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../discover.de.json";

const t = texts(table);

// What the play of the result line of the Entdecken deck judges (US-ENT-04, US-QS-15, SG-TOUCH-01, F-0231): after a "Wünschen" the
// line stands under the card, the decision row does not move, and its "Rückgängig" is a 44 px target that is the topmost element at
// its centre. The page is one scroll view (US-QS-32): at 200 % text the row is pinned above the tab bar and may cover the lower card
// (owner decision 2026-12-04), so the play checks that the row keeps its place in the window instead of its flow position.
// It reads the real layout; jsdom has none, so the play returns before its first measure there.

export type TextSize = "normal" | "large";

/** The size of a touch target (SG-TOUCH-01, DS-15). */
const TARGET = 44;
/** Sub-pixel rounding of a box is no overlap. */
const TOLERANCE = 1;
/** How far the focus ring of a button reaches past its box, in px: the ring of 2 px and its offset of 2 px (`Button`, DS-37). */
const RING = 4;
/** The font size of the card at 200 % text: the root size is twice the normal 16 px (the card has no size container, issue 2777). */
const LARGE_FONT_PX = 24;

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

/** The window of an element that shows: the viewport cut by every ancestor that clips on an axis (`overflow` is not `visible`). */
function windowOf(element: Element): Box {
  const shown: Box = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (
    let at = element.parentElement;
    at && at !== document.documentElement;
    at = at.parentElement
  ) {
    const style = getComputedStyle(at);
    const box = boxOf(at);
    if (style.overflowY !== "visible") {
      shown.top = Math.max(shown.top, box.top);
      shown.bottom = Math.min(shown.bottom, box.bottom);
    }
    if (style.overflowX !== "visible") {
      shown.left = Math.max(shown.left, box.left);
      shown.right = Math.min(shown.right, box.right);
    }
  }
  return shown;
}

/** Whether `button` is the topmost element at the middle of its box: nothing lies over it. */
function onTop(button: Element, box: Box): boolean {
  const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  return hit !== null && button.contains(hit);
}

/**
 * Decides the first card with "Wünschen" and judges the result line: the decision row keeps its place in the window (it does not
 * jump when the result comes), the line stands under the card, and its button is whole, 44 px and on top. At the normal size the
 * line also lies above the row and the frame does not scroll.
 */
export async function judgeResultLine(canvas: HTMLElement, size: TextSize): Promise<void> {
  const first = frontCard(canvas);
  if (!hasLayout(first)) return;
  await waitForTextSize(canvas, size);
  await settle();
  const wish = must(
    Array.from(canvas.querySelectorAll("button")).find((b) => b.textContent === t("deck.yes")),
    "the button Wünschen",
  );
  const row = must(wish.parentElement?.parentElement, "the row of decision buttons");
  const cardBefore = boxOf(frontCard(canvas));
  // The row's place in the window before the result: pinned above the tab bar at 200 % text, in the flow at the normal size.
  const rowTopBefore = boxOf(row).top;
  wish.click();
  const undo = await waitForUndo(canvas);
  await settle();
  const line = must(canvas.querySelector("[data-decision-line]"), "the result line");
  const [lineBox, rowBox] = [boxOf(line), boxOf(row)];
  check(
    Math.abs(rowBox.top - rowTopBefore) <= TOLERANCE,
    `the decision row does not move: it starts at ${rowTopBefore} px before the result and at ${rowBox.top} px with it (text ${size})`,
  );
  // At 200 % text the card is taller than the window and leaves the flow with the decision, so the line moves up with it, and the
  // pinned row may cover the lower part of the line (owner decision 2026-12-04): the line's place is judged at the normal size only.
  if (size === "normal") {
    check(
      lineBox.top >= cardBefore.bottom - TOLERANCE,
      `the line is under the card: it starts at ${lineBox.top} px, the card ends at ${cardBefore.bottom} px (text ${size})`,
    );
    check(
      lineBox.bottom <= rowBox.top + TOLERANCE,
      `the line is above the decision row: it ends at ${lineBox.bottom} px, the row starts at ${rowBox.top} px (text ${size})`,
    );
  }
  // Scrolled to the middle of the frame, not to its edge: the ring of a button that sits flush with the edge is cut by the edge of every scroll box.
  undo.scrollIntoView({ block: "center" });
  judgeUndoButton(undo, boxOf(undo), size);
  // The page is the one scroll view (US-QS-32, DS-58): the deck is no box of its own that scrolls at the normal size.
  if (size === "normal")
    check(
      frontCard(canvas).closest("[data-scroll-region]") === null,
      "the deck is no scroll region: the page scrolls as one view (DS-61)",
    );
}

/** The button "Rückgängig" itself: a 44 px target, on top at its centre, and its keyboard ring whole inside the window that shows. */
function judgeUndoButton(undo: Element, button: Box, size: TextSize): void {
  const [width, height] = [button.right - button.left, button.bottom - button.top];
  check(
    width >= TARGET - TOLERANCE && height >= TARGET - TOLERANCE,
    `Rückgängig is a ${TARGET} px target: it is ${width} x ${height} px (text ${size})`,
  );
  check(
    onTop(undo, button),
    `Rückgängig is not covered: another element is on top of its centre (text ${size})`,
  );
  // The keyboard ring of the focused button stands whole in the window that shows (SC 2.4.7, 2.4.11): no box of the page clips it.
  const shown = windowOf(undo);
  check(
    button.top - RING >= shown.top - TOLERANCE &&
      button.bottom + RING <= shown.bottom + TOLERANCE &&
      button.left - RING >= shown.left - TOLERANCE &&
      button.right + RING <= shown.right + TOLERANCE,
    `the focus ring of Rückgängig is cut off: the button spans ${button.top} to ${button.bottom} px and ${button.left} to ${button.right} px, the window ${shown.top} to ${shown.bottom} px and ${shown.left} to ${shown.right} px (text ${size})`,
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
