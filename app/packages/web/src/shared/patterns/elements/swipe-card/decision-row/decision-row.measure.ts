import { check, must } from "@/shared/testing/story-frame/story-play";
import { boxOf } from "@/shared/testing/story-frame/table-measure";

// What the plays of both card decks judge about the card and the decision row (US-QS-15, US-ENT-01, US-TAU-01, issues 3072, 3316):
// at the normal text size the row is 113 px high and stands 24 px under the card, the page does not scroll, and nothing lies over
// the card in front.

/** Sub-pixel rounding of a box is no overlap. */
export const TOLERANCE = 1;
/** Border 1, padding 8, button 44, gap 8, button 44, padding 8, in px at the normal text size (SG-BTN-07, SG-BTN-08). */
const ROW_HEIGHT = 113;
/** The room between the card and the row: the stack reserve of the card (16) and the gap of the column (8). */
const CARD_GAP = 24;

/** The smallest width of the picture of a card, which stays a 4:3 box (SG-PHOTO-01, the floor of the one-screen gate). */
const PICTURE_WIDTH = 120;

/**
 * The front of a card on a phone, at the top of the page (US-QS-15, US-ENT-01, US-TAU-01): every name and the facts end above
 * the decision row without a scroll, and the picture is still a 4:3 box at least 120 px wide, never a strip.
 */
export function judgeCardAboveRow(card: Element, row: Element): void {
  const rowTop = boxOf(row).top;
  must(card.querySelector("h2"), "the name of the card");
  for (const part of Array.from(card.querySelectorAll("h2, h2 ~ p, ul"))) {
    const bottom = boxOf(part).bottom;
    check(
      bottom <= rowTop + TOLERANCE,
      `the names and facts stand above the decision row: "${part.textContent}" ends at ${bottom} px, the row starts at ${rowTop} px`,
    );
  }
  const box = boxOf(must(card.querySelector("[data-card-picture] > div"), "the picture box"));
  const [width, height] = [box.right - box.left, box.bottom - box.top];
  check(
    width >= PICTURE_WIDTH - TOLERANCE && Math.abs((width / height) * (3 / 4) - 1) <= 0.02,
    `the picture stays a 4:3 box at least ${PICTURE_WIDTH} px wide: it is ${width} x ${height} px`,
  );
}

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

/** The page does not scroll: nothing of it stands below the window (US-ENT-01, US-TAU-01, issue 3316). */
export function judgeNoScroll(when: string): void {
  const over = document.documentElement.scrollHeight - window.innerHeight;
  check(
    over <= TOLERANCE,
    `the page does not scroll ${when}: it is ${over} px higher than the window of ${window.innerHeight} px`,
  );
}

/** The top of a card is taken by its own grip for a drag (`SwipeCard`), which is part of the card. */
const ownGrip = (card: Element, hit: Element) =>
  hit.matches("[data-grip]") && (hit.parentElement?.contains(card) ?? false);

/** Nothing lies over the card: near its top, at its middle and near its foot the card itself is on top (issue 3316). */
export function judgeNothingOverCard(card: Element, when: string): void {
  const box = boxOf(card);
  const x = (box.left + box.right) / 2;
  for (const y of [box.top + 8, (box.top + box.bottom) / 2, box.bottom - 8]) {
    const hit = document.elementFromPoint(x, y);
    check(
      hit !== null && (card.contains(hit) || ownGrip(card, hit)),
      `nothing lies over the card ${when}: at ${x} / ${y} px another element is on top: ${hit?.outerHTML.slice(0, 160) ?? "none"}`,
    );
  }
}

/**
 * A story that names its width must run at it: the page frame (`data-page-frame`) has the width of the phone, whatever the window
 * is (the conformance opens every story in a window of 360 px), so a story that forgot its width would pass a measure at the
 * wrong size.
 */
export function judgeFrameWidth(canvas: HTMLElement, width: number): void {
  const box = boxOf(must(canvas.querySelector("[data-page-frame]"), "the page frame"));
  check(
    Math.abs(box.right - box.left - width) <= TOLERANCE,
    `the story runs at ${width} px wide, the page frame is ${box.right - box.left} px wide`,
  );
}
