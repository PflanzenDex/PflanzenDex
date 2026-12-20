import { texts } from "@/shared/lib/text-rules/texts";
import { check, hasLayout, must, waitUntil } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle, type Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../../../swap.de.json";
import { OWNER } from "./deck-fit.frame";

const t = texts(table);

// What the play of the card of the match deck judges (US-QS-15, US-TAU-01, SG-TYPE-04, issue 2637): at 200 % text the card keeps
// the height of its content and the frame scrolls, instead of the card shrinking under its own text; at the normal text size the
// card takes the free height of the one-screen frame. It reads the real layout; jsdom has none, so the play returns before its
// first measure there.

export type TextSize = "normal" | "large";

/** The least height of a card whose content (picture, name, byline, facts) is whole: far above the 32 px of a squeezed card. */
const MIN_CARD = 150;
/** The hit area of "Rückgängig" in the result line of a Yes (SG-TOUCH-01); the line reserves its room from the first card on. */
const MIN_LINE = 44;
/**
 * At the normal size the card ends this close above the buttons, in px: the stack reserve of the card (16), the gap of the column
 * (8), the border and the padding of the row (9), the room of the result line (44) and its gap (8), and some room for rounding.
 * A row that stands further away leaves more.
 */
const MAX_GAP = 40 + MIN_LINE + 8;
/** Sub-pixel rounding of a box is no overlap. */
export const TOLERANCE = 1;

const height = (box: Box) => box.bottom - box.top;

export const CARD = "article[aria-labelledby='match-title']";

/** The root font size of 200 % text is twice the normal one (16 px): the card's text takes it. */
const LARGE_FONT_PX = 24;

/**
 * Whether the card is set at 200 % text. The card has no size container any more (issue 2777: its height is its content), so
 * its font size is the mark of the text size the play judges. The deck follows a text size a few frames after it is set
 * (`useLargeText`, issue 2617), and on a loaded machine later (issue 2637): a measure before the follow judges a state that no
 * keeper sees for long.
 */
const isLarge = (card: Element) => parseFloat(getComputedStyle(card).fontSize) >= LARGE_FONT_PX;

/**
 * Waits until the deck follows the text size a play judges. Every play that measures the deck at a text size calls it before its
 * first measure (issue 2643: the play of the info button measured at 200 % text before the deck followed it).
 */
export async function waitForTextSize(canvas: HTMLElement, size: TextSize): Promise<void> {
  const card = must(canvas.querySelector(CARD), "the card of the deck");
  await waitUntil(
    () => isLarge(card) === (size === "large"),
    `the deck follows the ${size} text size`,
  );
}

/** The parts of the deck the play measures: the card with its name and byline, the result line and the three decision buttons below it. */
export function partsOf(canvas: HTMLElement) {
  const card = must(canvas.querySelector(CARD), "the card of the deck");
  const byline = t("card.byline", { name: OWNER });
  const buttons = [t("stamp.no"), t("stamp.later"), t("stamp.yes")].map((label) => ({
    label,
    element: must(canvas.querySelector(`button[aria-label^="${label}:"]`), `the button ${label}`),
  }));
  return {
    card,
    line: must(canvas.querySelector("[data-result-line]"), "the result line"),
    buttons,
    lines: [
      {
        label: "the name",
        element: must(card.querySelector("#match-title"), "the name of the card"),
      },
      {
        label: "the byline",
        element: must(
          Array.from(card.querySelectorAll("p")).find((line) => line.textContent === byline),
          "the byline of the card",
        ),
      },
    ],
    frame: must(card.parentElement, "the frame of the deck"),
  };
}

/**
 * The card of the deck in the frame of the page. At every size the card is whole (as high as its content, the name and the
 * byline inside it) and the decision buttons stand below it at the normal size, and never cover its name or byline at 200 % text.
 * The page is one scroll view (US-QS-32, issue 2777).
 */
export async function judgeDeckFit(canvas: HTMLElement, size: TextSize): Promise<void> {
  const first = must(canvas.querySelector(CARD), "the card of the deck");
  if (!hasLayout(first)) return;
  await waitForTextSize(canvas, size);
  await settle();
  const { card, lines, frame, line: resultLine, ...rest } = partsOf(canvas);
  // The boxes are read after the layout has settled: a box read before the fonts are in and the text size is followed is stale.
  const buttons = rest.buttons.map(({ label, element }) => ({ label, box: boxOf(element) }));
  const box = boxOf(card);
  check(
    height(box) >= MIN_CARD,
    `the card is at least ${MIN_CARD} px high: it is ${height(box)} px (text ${size})`,
  );
  check(
    card.scrollHeight <= card.clientHeight + TOLERANCE,
    `the card is as high as its content: ${card.scrollHeight} px of content in ${card.clientHeight} px (text ${size})`,
  );
  for (const { label, element } of lines) {
    const line = boxOf(element);
    check(
      line.top >= box.top - TOLERANCE && line.bottom <= box.bottom + TOLERANCE,
      `${label} is inside the card: it spans ${line.top} to ${line.bottom} px, the card ${box.top} to ${box.bottom} px (text ${size})`,
    );
  }
  // The line of a Yes keeps the room of its 44 px button before any Yes, so the result moves nothing (SG-FEED-05, US-TAU-02),
  // and the buttons stand below it.
  const room = boxOf(resultLine);
  check(
    height(room) >= MIN_LINE - TOLERANCE,
    `the result line keeps the room of its ${MIN_LINE} px button: it is ${height(room)} px high (text ${size})`,
  );
  for (const { label, box: button } of buttons)
    check(
      button.top >= room.bottom - TOLERANCE,
      `the button ${label} is below the result line: it starts at ${button.top} px, the line ends at ${room.bottom} px (text ${size})`,
    );
  // At the normal size the row stands below the card. At 200 % text the row is pinned above the tab bar (owner decision
  // 2026-12-04, issue 2777): it may cover the lower part of the card, so the play checks only that it can be reached below.
  if (size === "normal")
    for (const { label, box: button } of buttons)
      check(
        button.top >= box.bottom - TOLERANCE,
        `the button ${label} is below the card: it starts at ${button.top} px, the card spans ${box.top} to ${box.bottom} px (text ${size})`,
      );
  // A button scrolls into the window, as it does for a keeper who reaches it by keyboard or by scrolling: none is cut off.
  for (const { label, element } of rest.buttons) {
    element.scrollIntoView({ block: "nearest" });
    // The page is one scroll view (issue 2777), so the window is what shows a button, not the box of the frame.
    const [button, shown] = [boxOf(element), { top: 0, bottom: window.innerHeight }];
    check(
      button.top >= shown.top - TOLERANCE && button.bottom <= shown.bottom + TOLERANCE,
      `the button ${label} is reachable: scrolled into view it spans ${button.top} to ${button.bottom} px, the window ${shown.top} to ${shown.bottom} px (text ${size})`,
    );
  }
  // The page is the one scroll view (US-QS-32, DS-58): the deck is no scroll region at any size, and at 200 % text the page scrolls.
  check(
    frame.closest("[data-scroll-region]") === null,
    `the deck is no scroll region: the page scrolls as one view (text ${size})`,
  );
  if (size === "large") return;
  const gap = Math.min(...buttons.map((button) => button.box.top)) - box.bottom;
  check(
    gap <= MAX_GAP,
    `the buttons stand right below the card: ${gap} px lie between the card and the buttons (at most ${MAX_GAP})`,
  );
}

/**
 * At 200 % text a card with a name of one long word stays whole sideways (F-0283): no box inside the card reaches past its right
 * edge, the card has no hidden width of its content, and neither the frame nor the page scrolls sideways. The play waits until the
 * deck follows the large text size.
 */
export async function judgeNoSidewaysOverflow(canvas: HTMLElement): Promise<void> {
  const first = must(canvas.querySelector(CARD), "the card of the deck");
  if (!hasLayout(first)) return;
  await waitForTextSize(canvas, "large");
  await settle();
  const card = must(canvas.querySelector(CARD), "the card of the deck");
  const edge = boxOf(card).right;
  for (const element of Array.from(card.querySelectorAll("h2, p, span, li, a, button, figure"))) {
    const box = boxOf(element);
    if (box.right - box.left === 0) continue;
    check(
      box.right <= edge + TOLERANCE,
      `${element.tagName.toLowerCase()} "${(element.textContent ?? "").slice(0, 24)}" sticks out of the card by ${Math.round((box.right - edge) * 10) / 10} px (it ends at ${box.right} px, the card at ${edge} px)`,
    );
  }
  check(
    card.scrollWidth <= card.clientWidth + TOLERANCE,
    `the card has no hidden width: ${card.scrollWidth} px of content in ${card.clientWidth} px`,
  );
  const root = document.documentElement;
  check(
    root.scrollWidth <= root.clientWidth + TOLERANCE,
    `the page does not scroll sideways: ${root.scrollWidth} px of content in ${root.clientWidth} px`,
  );
}
