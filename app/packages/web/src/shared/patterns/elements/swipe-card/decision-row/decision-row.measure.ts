import { check } from "@/shared/testing/story-frame/story-play";
import { boxOf, type Box } from "@/shared/testing/story-frame/table-measure";

// What the plays of both card decks judge about the decision row and the result line (US-QS-15, US-ENT-04, US-TAU-02, issue 3072):
// at the normal text size the row is 113 px high and stands 24 px under the card, before and with a result; the result line lies
// over the card and covers no control of it; its "Rückgängig" is a 44 px target, on top at its centre, with a whole focus ring.

/** Sub-pixel rounding of a box is no overlap. */
export const TOLERANCE = 1;
/** Border 1, padding 8, button 44, gap 8, button 44, padding 8, in px at the normal text size (SG-BTN-07, SG-BTN-08). */
export const ROW_HEIGHT = 113;
/** The room between the card and the row: the stack reserve of the card (16) and the gap of the column (8). */
export const CARD_GAP = 24;
/** The size of a touch target (SG-TOUCH-01, DS-15). */
const TARGET = 44;
/** How far the focus ring of a button reaches past its box, in px: the ring of 2 px and its offset of 2 px (`Button`, DS-37). */
const RING = 4;
/** The room between the hit area of a target and the next target (SG-TOUCH-01). */
const GAP = 8;

/** The decision row under `card`, at the normal text size: its height and the room between the two (`when` names the state). */
export function judgeRowUnderCard(card: Element, row: Element, when: string): void {
  const [cardBox, rowBox] = [boxOf(card), boxOf(row)];
  const height = rowBox.bottom - rowBox.top;
  check(
    Math.abs(height - ROW_HEIGHT) <= TOLERANCE,
    `the decision row is ${ROW_HEIGHT} px high ${when}: it is ${height} px`,
  );
  const gap = rowBox.top - cardBox.bottom;
  check(
    Math.abs(gap - CARD_GAP) <= TOLERANCE,
    `${CARD_GAP} px lie between the card and the decision row ${when}: ${gap} px do`,
  );
}

/** The result line lies over the card, inside its box, and covers none of its links and buttons (issue 3072). */
export function judgeLineOverCard(card: Element, line: Element, when: string): void {
  const [cardBox, lineBox] = [boxOf(card), boxOf(line)];
  check(
    lineBox.top >= cardBox.top - TOLERANCE && lineBox.bottom <= cardBox.bottom + TOLERANCE,
    `the result line lies over the card ${when}: it spans ${lineBox.top} to ${lineBox.bottom} px, the card ${cardBox.top} to ${cardBox.bottom} px`,
  );
  for (const control of Array.from(card.querySelectorAll("a, button"))) {
    const box = boxOf(control);
    const apart =
      box.bottom <= lineBox.top + TOLERANCE ||
      box.top >= lineBox.bottom - TOLERANCE ||
      box.right <= lineBox.left + TOLERANCE ||
      box.left >= lineBox.right - TOLERANCE;
    check(
      apart,
      `the result line covers no control of the card ${when}: it spans ${lineBox.top} to ${lineBox.bottom} px, a control ${box.top} to ${box.bottom} px`,
    );
  }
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
 * The hit area of "Rückgängig" keeps 8 px from the first decision button below it (SG-TOUCH-01): a wrapped line puts the button on
 * its last line, and its 44 px hang past the line, so the gap of the column alone is not enough (issue 2769 item 4).
 */
export function judgeRoomToButtons(undo: Box, row: Element, size: string): void {
  const first = Math.min(...Array.from(row.querySelectorAll("button")).map((b) => boxOf(b).top));
  check(
    first - undo.bottom >= GAP - TOLERANCE,
    `Rückgängig keeps ${GAP} px from the decision buttons: its hit area ends at ${undo.bottom} px, the first button starts at ${first} px (text ${size})`,
  );
}

/** The button "Rückgängig" itself: a 44 px target, on top at its centre, and its keyboard ring whole inside the window that shows. */
export function judgeUndoButton(undo: Element, button: Box, size: string): void {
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
