// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import { judgeResultLine } from "./deck-fit.play";

// US-ENT-04, US-QS-15 (F-0231): the measures of the result line play, run against the boxes this test sets. jsdom has no layout, so
// the story test returns before the first measure (deck-fit.stories.test.tsx). Here `getBoundingClientRect` and
// `getClientRects` report a box for each element; the browser run of the conformance judges the real boxes.

const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };
const boxes = new Map<Element, Box>();
/** The `container-type` of an element: "size" for the card of the normal text size (it takes the free height), else "normal". */
const containers = new Map<Element, string>();
/** The `overflow` of an element that clips (`hidden`); every other element shows what leaves its box. */
const clips = new Map<Element, string>();
/** False: the elements report no client rects, as in jsdom (no layout). */
let laidOut = true;
/** What `document.elementFromPoint` answers: the element on top at the centre of the button. */
let onTop: Element | null = null;

const rect = (box: Box) =>
  ({
    ...box,
    x: box.left,
    y: box.top,
    width: box.right - box.left,
    height: box.bottom - box.top,
  }) as DOMRect;
const at = (top: number, bottom: number, left = 16, right = 344): Box => ({
  top,
  left,
  right,
  bottom,
});
const sizeOf = (element: Element, scrollHeight: number, clientHeight: number) => {
  Object.defineProperty(element, "scrollHeight", { value: scrollHeight, configurable: true });
  Object.defineProperty(element, "clientHeight", { value: clientHeight, configurable: true });
};

/**
 * The deck as the play reads it, in a frame 640 px high: the card from 68 to 400 px, the line from 408 to 428 px, the row of
 * decision buttons from 520 to 568 px. A click on "Wünschen" puts the button "Rückgängig" into the line, as the deck does after
 * the write; its box is 44 px high around the line. The defaults pass at the normal text size.
 */
function deck() {
  const canvas = document.createElement("div");
  const frame = document.createElement("div");
  const card = document.createElement("article");
  const hidden = document.createElement("div");
  const under = document.createElement("article");
  const line = document.createElement("div");
  const row = document.createElement("div");
  const inner = document.createElement("div");
  const wish = document.createElement("button");
  const undo = document.createElement("button");
  line.setAttribute("data-decision-line", "");
  hidden.setAttribute("aria-hidden", "true");
  wish.textContent = "Wünschen";
  undo.textContent = "Rückgängig";
  hidden.append(under);
  inner.append(wish);
  row.append(inner);
  frame.append(hidden, card, line, row);
  canvas.append(frame);
  document.body.append(canvas);
  wish.addEventListener("click", () => line.append(undo));
  boxes.set(frame, at(0, 640, 0, 360));
  boxes.set(card, at(68, 400));
  boxes.set(under, at(76, 408));
  boxes.set(line, at(408, 428));
  boxes.set(undo, at(396, 440, 140, 220));
  boxes.set(row, at(520, 568));
  sizeOf(frame, 568, 568);
  containers.set(card, "size");
  onTop = undo;
  return { canvas, frame, card, line, row, undo, wish };
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rect(boxes.get(this) ?? ZERO);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const box = boxes.get(this);
    return (laidOut && box ? [rect(box)] : []) as unknown as DOMRectList;
  });
  vi.spyOn(window, "getComputedStyle").mockImplementation(
    (element: Element) =>
      ({
        containerType: containers.get(element) ?? "normal",
        overflowX: clips.get(element) ?? "visible",
        overflowY: clips.get(element) ?? "visible",
      }) as unknown as CSSStyleDeclaration,
  );
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(document, "elementFromPoint", {
    value: () => onTop,
    configurable: true,
  });
  // jsdom loads no fonts: `settle` waits for `document.fonts.ready` and two animation frames, which run at once here.
  Object.defineProperty(document, "fonts", {
    value: { ready: Promise.resolve() },
    configurable: true,
  });
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    frame(0);
    return 0;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(document, "elementFromPoint");
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  boxes.clear();
  containers.clear();
  clips.clear();
  laidOut = true;
  onTop = null;
  document.body.replaceChildren();
});

describe("US-ENT-04 · US-QS-15 · the result line of the Entdecken deck: the play measures", () => {
  it("US-ENT-04 without layout (jsdom) the play returns before its first measure and presses nothing", async () => {
    laidOut = false;
    const { canvas, line } = deck();
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
    expect(line.children).toHaveLength(0);
  });

  it("US-ENT-04 the normal text size passes: the line is under the card and above the row, its button is 44 px and on top, nothing scrolls", async () => {
    const { canvas, line } = deck();
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
    expect(line.children).toHaveLength(1);
  });

  it("US-ENT-04 the card underneath (aria-hidden) is not the card the line is measured against", async () => {
    const { canvas, card } = deck();
    // The card underneath reaches far down; only the card in front counts.
    const under = canvas.querySelector("[aria-hidden='true'] article") as Element;
    boxes.set(under, at(76, 600));
    boxes.set(card, at(68, 400));
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-ENT-04 200 % text passes without the check that the frame does not scroll: the frame scrolls then", async () => {
    const { canvas, card, frame } = deck();
    containers.set(card, "normal");
    sizeOf(frame, 1177, 496);
    await expect(judgeResultLine(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-ENT-04 SC 2.4.7 a box that clips and ends inside the focus ring of the button fails: the ring is cut off", async () => {
    const { canvas, frame, undo } = deck();
    // The button spans 396 to 440 px; a clipping frame that ends at 442 px leaves 2 px of the 4 px ring.
    clips.set(frame, "hidden");
    boxes.set(frame, at(0, 442, 0, 360));
    sizeOf(frame, 442, 442);
    boxes.set(undo, at(396, 440, 140, 220));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the focus ring of Rückgängig is cut off: the button spans 396 to 440 px and 140 to 220 px, the window 0 to 442 px and 0 to 360 px (text normal)",
    );
  });

  it("US-ENT-04 a clipping frame that leaves the ring whole passes", async () => {
    const { canvas, frame } = deck();
    clips.set(frame, "hidden");
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-ENT-04 the play scrolls the button into view before it reads its box", async () => {
    const { canvas, undo } = deck();
    await judgeResultLine(canvas, "normal");
    const scrolled = vi.mocked(Element.prototype.scrollIntoView);
    expect(scrolled.mock.instances).toEqual([undo]);
    expect(scrolled).toHaveBeenCalledWith({ block: "center" });
  });

  it("US-ENT-04 SG-FEED-05 a card that is 20 px lower once the line is there fails: the result must move nothing", async () => {
    const { canvas, card, row, wish } = deck();
    // The line wraps to a second line that was not reserved: the card gives up the room (the row stays 120 px below the card).
    wish.addEventListener("click", () => {
      boxes.set(card, at(68, 380));
      boxes.set(row, at(500, 548));
    });
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the result moves nothing: the card was 332 px high and is 312 px high with the line (text normal)",
    );
  });

  it("US-QS-32 SG-FEED-05 a decision row that moves down by 40 px once a long result wraps (200 % text) fails and names both distances", async () => {
    const { canvas, card, row, wish } = deck();
    containers.set(card, "normal");
    // At 200 % text the result wraps to three lines, which the room of two lines does not hold: the row gives way.
    wish.addEventListener("click", () => boxes.set(row, at(560, 608)));
    await expect(judgeResultLine(canvas, "large")).rejects.toThrow(
      "play: the decision row does not move: 120 px lay between the card and the row, 160 px lie there with the result (text large)",
    );
  });

  it("US-QS-32 a row that keeps its distance to the card passes at 200 % text, whatever the height of the card", async () => {
    const { canvas, card, row, wish, frame, line } = deck();
    containers.set(card, "normal");
    sizeOf(frame, 1177, 496);
    // The next card is 30 px higher than the one before; the room between card and row is the same.
    wish.addEventListener("click", () => {
      boxes.set(card, at(68, 430));
      boxes.set(line, at(438, 478));
      boxes.set(row, at(550, 598));
    });
    await expect(judgeResultLine(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-ENT-04 a line that starts above the end of the card fails and names both positions", async () => {
    const { canvas, line } = deck();
    boxes.set(line, at(380, 400));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the line is under the card: it starts at 380 px, the card ends at 400 px (text normal)",
    );
  });

  it("US-ENT-04 a line that reaches into the decision row fails", async () => {
    const { canvas, line } = deck();
    boxes.set(line, at(500, 540));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the line is above the decision row: it ends at 540 px, the row starts at 520 px (text normal)",
    );
  });

  it("US-ENT-04 SG-TOUCH-01 a button lower than 44 px fails", async () => {
    const { canvas, undo } = deck();
    boxes.set(undo, at(400, 428, 140, 220));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: Rückgängig is a 44 px target: it is 80 x 28 px (text normal)",
    );
  });

  it("US-ENT-04 a button that another element lies over fails", async () => {
    const { canvas, row } = deck();
    onTop = row;
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: Rückgängig is not covered: another element is on top of its centre (text normal)",
    );
  });

  it("US-ENT-04 a deck inside a scroll region fails at the normal size: the page is the one scroll view (US-QS-32)", async () => {
    const { canvas, frame } = deck();
    frame.setAttribute("data-scroll-region", "");
    sizeOf(frame, 700, 568);
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the deck is no scroll region: the page scrolls as one view (DS-61)",
    );
  });

  it("US-ENT-04 a deck in the flow of the page passes at the normal size, though it is taller than the window (US-QS-32)", async () => {
    const { canvas, frame } = deck();
    sizeOf(frame, 700, 568);
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-ENT-04 the play waits until the deck follows the text size (issue 2617)", async () => {
    const { canvas, card, frame } = deck();
    sizeOf(frame, 1177, 496);
    // The deck still shows the card of the normal size at 200 % text; it follows 80 ms later.
    setTimeout(() => containers.set(card, "normal"), 80);
    await expect(judgeResultLine(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-ENT-04 a deck that never follows the text size fails and names it", async () => {
    vi.useFakeTimers();
    const { canvas } = deck();
    const run = expect(judgeResultLine(canvas, "large")).rejects.toThrow(
      "play: the deck follows the large text size did not happen within 2000 ms",
    );
    await vi.advanceTimersByTimeAsync(2100);
    await run;
  });

  it("US-ENT-04 a deck whose button never appears fails and names it", async () => {
    vi.useFakeTimers();
    const { canvas, wish } = deck();
    wish.replaceWith(wish.cloneNode(true));
    const run = expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the result line shows Rückgängig did not happen within 4000 ms",
    );
    await vi.advanceTimersByTimeAsync(4100);
    await run;
  });

  it("US-ENT-04 a deck without the button Wünschen fails and names what is missing", async () => {
    const { canvas, wish } = deck();
    wish.textContent = "Anderes";
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the button Wünschen is missing",
    );
  });
});
