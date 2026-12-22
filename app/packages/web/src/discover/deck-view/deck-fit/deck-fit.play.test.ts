// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import { judgeResultLine, judgeShortWindow } from "./deck-fit.play";

// US-ENT-04, US-QS-15 (F-0231): the measures of the result line play, run against the boxes this test sets. jsdom has no layout, so
// the story test returns before the first measure (deck-fit.stories.test.tsx). Here `getBoundingClientRect` and
// `getClientRects` report a box for each element; the browser run of the conformance judges the real boxes.

const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };
const boxes = new Map<Element, Box>();
/** The font size of an element as the style reports it: "32px" for the card of 200 % text, else the normal "16px". */
const fonts = new Map<Element, string>();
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
 * The deck as the play reads it, in a frame 640 px high: the card from 68 to 400 px with "Mehr" in its lower part, the line over its
 * top from 76 to 120 px, and the row of decision buttons of 113 px from 424 to 537 px, 24 px under the card. A click on
 * "Wünschen" puts the button "Rückgängig" into the line, as the deck does after the write; the defaults pass at the normal size.
 */
function deck() {
  const canvas = document.createElement("div");
  const frame = document.createElement("div");
  const card = document.createElement("article");
  const more = document.createElement("button");
  const hidden = document.createElement("div");
  const under = document.createElement("article");
  const line = document.createElement("div");
  const row = document.createElement("div");
  const inner = document.createElement("div");
  const wish = document.createElement("button");
  const undo = document.createElement("button");
  line.setAttribute("data-decision-line", "");
  row.setAttribute("data-decision-row", "");
  frame.setAttribute("data-page-frame", "");
  hidden.setAttribute("aria-hidden", "true");
  wish.textContent = "Wünschen";
  undo.textContent = "Rückgängig";
  card.append(more);
  hidden.append(under);
  inner.append(wish);
  row.append(inner);
  frame.append(hidden, card, line, row);
  canvas.append(frame);
  document.body.append(canvas);
  wish.addEventListener("click", () => line.append(undo));
  boxes.set(frame, at(0, 640, 0, 360));
  boxes.set(card, at(68, 400));
  boxes.set(more, at(300, 344, 260, 344));
  boxes.set(under, at(76, 408));
  boxes.set(line, at(76, 120));
  boxes.set(undo, at(76, 120, 140, 220));
  boxes.set(row, at(424, 537));
  boxes.set(wish, at(433, 477, 16, 344));
  sizeOf(frame, 568, 568);
  onTop = undo;
  return { canvas, frame, card, more, line, row, undo, wish };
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
        fontSize: fonts.get(element) ?? "16px",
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
  fonts.clear();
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

  it("US-ENT-04 the normal text size passes: the line lies over the card, the row is 113 px high and 24 px under it, the button is 44 px and on top", async () => {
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
    fonts.set(card, "32px");
    sizeOf(frame, 1177, 496);
    await expect(judgeResultLine(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-ENT-04 SC 2.4.7 a box that clips and ends inside the focus ring of the button fails: the ring is cut off", async () => {
    const { canvas, frame } = deck();
    // The button spans 76 to 120 px; a clipping frame that starts at 74 px leaves 2 px of the 4 px ring.
    clips.set(frame, "hidden");
    boxes.set(frame, at(74, 640, 0, 360));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the focus ring of Rückgängig is cut off: the button spans 76 to 120 px and 140 to 220 px, the window 74 to 640 px and 0 to 360 px (text normal)",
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

  it("US-QS-15 a decision row that is 105 px high before the result fails and names it", async () => {
    const { canvas, row } = deck();
    boxes.set(row, at(424, 529));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the decision row is 113 px high before the result (text normal): it is 105 px",
    );
  });

  it("US-QS-15 a room of 80 px between the card and the decision row fails and names it", async () => {
    const { canvas, row } = deck();
    boxes.set(row, at(480, 593));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: 24 px lie between the card and the decision row before the result (text normal): 80 px do",
    );
  });

  it("US-ENT-04 SG-FEED-05 a row that grows with the result fails: the result takes room of the row", async () => {
    const { canvas, row, wish } = deck();
    wish.addEventListener("click", () => boxes.set(row, at(424, 581)));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the decision row is 113 px high with the result (text normal): it is 157 px",
    );
  });

  it("US-ENT-04 SG-FEED-05 the row may move with the next card in the flow at normal text: the result moves nothing", async () => {
    const { canvas, card, row, wish } = deck();
    // The next card is 30 px shorter, so the row in the flow moves up with it.
    wish.addEventListener("click", () => {
      boxes.set(card, at(68, 370));
      boxes.set(row, at(394, 507));
    });
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-QS-32 SG-FEED-05 a decision row that moves down by 40 px with the result at 200 % text fails and names both positions", async () => {
    const { canvas, card, row, wish } = deck();
    fonts.set(card, "32px");
    wish.addEventListener("click", () => boxes.set(row, at(464, 577)));
    await expect(judgeResultLine(canvas, "large")).rejects.toThrow(
      "play: the pinned decision row does not move: it starts at 424 px before the result and at 464 px with it (text large)",
    );
  });

  it("US-QS-32 a pinned row keeps its place in the window at 200 % text, whatever the height of the card above it", async () => {
    const { canvas, card, frame, wish } = deck();
    fonts.set(card, "32px");
    sizeOf(frame, 1177, 496);
    // The next card is 30 px shorter and the pinned row stays where it is in the window.
    wish.addEventListener("click", () => boxes.set(card, at(68, 370)));
    await expect(judgeResultLine(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-ENT-04 SG-TOUCH-01 issue 2769 item 4 a hit area of Rückgängig that ends 5 px above the first decision button fails and names both positions", async () => {
    const { canvas, undo, wish } = deck();
    boxes.set(undo, at(468, 512, 140, 220));
    boxes.set(wish, at(517, 561, 16, 344));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: Rückgängig keeps 8 px from the decision buttons: its hit area ends at 512 px, the first button starts at 517 px (text normal)",
    );
  });

  it("US-ENT-04 SG-TOUCH-01 issue 2769 item 4 exactly 8 px between the hit area and the first decision button pass", async () => {
    const { canvas, undo, wish } = deck();
    boxes.set(undo, at(468, 512, 140, 220));
    boxes.set(wish, at(520, 564, 16, 344));
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-ENT-04 SG-TOUCH-01 at 200 % text the pinned row may lie over the card, so the 8 px are judged at the normal size only", async () => {
    const { canvas, card, frame, undo, wish } = deck();
    fonts.set(card, "32px");
    sizeOf(frame, 1177, 496);
    boxes.set(undo, at(468, 512, 140, 220));
    boxes.set(wish, at(517, 561, 16, 344));
    await expect(judgeResultLine(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-ENT-04 SG-FEED-05 issue 2769 item 3 a decision row that moves by 12 px with a card of the same height fails at the normal size and names both positions", async () => {
    const { canvas, row, wish } = deck();
    wish.addEventListener("click", () => boxes.set(row, at(436, 549)));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the decision row moves only with the card: the card is 332 px high before the decision and 332 px after it, the row starts at 424 px and then at 436 px (text normal)",
    );
  });

  it("US-ENT-04 SG-FEED-05 issue 2769 item 3 a next card that wraps one line more (24 px) moves the row by 24 px with it: the result adds nothing, so it passes", async () => {
    const { canvas, card, row, wish } = deck();
    wish.addEventListener("click", () => {
      boxes.set(card, at(68, 424));
      boxes.set(row, at(448, 561));
    });
    await expect(judgeResultLine(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-ENT-04 SG-FEED-05 issue 2769 item 3 a next card that is 24 px taller and a row that moves by 36 px fails: 12 px come from the result", async () => {
    const { canvas, card, row, wish } = deck();
    wish.addEventListener("click", () => {
      boxes.set(card, at(68, 424));
      boxes.set(row, at(460, 573));
    });
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the decision row moves only with the card: the card is 332 px high before the decision and 356 px after it, the row starts at 424 px and then at 460 px (text normal)",
    );
  });

  it("US-ENT-04 issue 2769 item 3 a story that asks for 393 px but whose page frame is 360 px wide fails: a width that is not applied passes no measure", async () => {
    const { canvas } = deck();
    await expect(judgeResultLine(canvas, "normal", { width: 393 })).rejects.toThrow(
      "play: the story runs at 393 px wide, the page frame is 360 px wide",
    );
  });

  it("US-ENT-04 issue 2769 item 3 a story whose page frame has the width it asks for passes, whatever the window is", async () => {
    const { canvas, frame } = deck();
    // The conformance opens the story in a window of 360 px; the frame has the 393 px of the story itself.
    vi.stubGlobal("innerWidth", 360);
    boxes.set(frame, at(0, 640, 0, 393));
    await expect(judgeResultLine(canvas, "normal", { width: 393 })).resolves.toBeUndefined();
  });

  it("US-ENT-04 issue 2769 item 3 a frame that is half a pixel off its width passes: sub-pixel rounding is no other width", async () => {
    const { canvas, frame } = deck();
    boxes.set(frame, at(0, 640, 0, 360.5));
    await expect(judgeResultLine(canvas, "normal", { width: 360 })).resolves.toBeUndefined();
  });

  it("US-ENT-04 issue 2769 item 3 a story that names a width but has no page frame fails and names what is missing", async () => {
    const { canvas, frame } = deck();
    frame.removeAttribute("data-page-frame");
    await expect(judgeResultLine(canvas, "normal", { width: 360 })).rejects.toThrow(
      "play: the page frame is missing",
    );
  });

  it("US-ENT-04 a line that reaches past the card fails and names both boxes", async () => {
    const { canvas, line } = deck();
    boxes.set(line, at(380, 424));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the result line lies over the card (text normal): it spans 380 to 424 px, the card 68 to 400 px",
    );
  });

  it("US-ENT-04 a line that starts above the card fails: it does not lie over the card", async () => {
    const { canvas, line } = deck();
    boxes.set(line, at(40, 84));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the result line lies over the card (text normal): it spans 40 to 84 px, the card 68 to 400 px",
    );
  });

  it("US-ENT-04 a line that covers a control of the card fails and names the control's box", async () => {
    const { canvas, line } = deck();
    boxes.set(line, at(76, 320));
    await expect(judgeResultLine(canvas, "normal")).rejects.toThrow(
      "play: the result line covers no control of the card (text normal): it spans 76 to 320 px, a control 300 to 344 px",
    );
  });

  it("US-ENT-04 SG-TOUCH-01 a button lower than 44 px fails", async () => {
    const { canvas, undo } = deck();
    boxes.set(undo, at(76, 104, 140, 220));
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
    // The deck still shows the text of the normal size at 200 % text; it follows 80 ms later.
    setTimeout(() => fonts.set(card, "32px"), 80);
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

describe("US-QS-15 · US-ENT-01 · a short phone window: the play of the Entdecken card (issue 3072)", () => {
  it("US-QS-15 without layout (jsdom) the play returns before its first measure", async () => {
    laidOut = false;
    const { canvas } = deck();
    await expect(judgeShortWindow(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-15 the name above the decision row and a 4:3 picture pass; a name under the row fails", async () => {
    const { canvas, card } = deck();
    vi.stubGlobal("innerHeight", 640);
    const figure = document.createElement("figure");
    const picture = document.createElement("div");
    const name = document.createElement("h2");
    name.textContent = "Echte Aloe";
    figure.setAttribute("data-card-picture", "");
    figure.append(picture);
    card.append(figure, name);
    boxes.set(picture, at(100, 196, 116, 244));
    boxes.set(name, at(210, 240));
    await expect(judgeShortWindow(canvas)).resolves.toBeUndefined();
    boxes.set(name, at(400, 440));
    await expect(judgeShortWindow(canvas)).rejects.toThrow('"Echte Aloe" ends at 440 px');
  });
});
