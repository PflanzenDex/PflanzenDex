// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import { judgeDeckFits, judgeRefusalFits } from "./deck-fit.play";

// US-ENT-01 (issue 3316): the measures of the Entdecken deck plays, run against the boxes this test sets. jsdom has no layout, so
// the story test returns before the first measure (deck-fit.stories.test.tsx). Here `getBoundingClientRect` and
// `getClientRects` report a box for each element; the browser run of the conformance judges the real boxes.

const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };
const boxes = new Map<Element, Box>();
/** False: the elements report no client rects, as in jsdom (no layout). */
let laidOut = true;
/** What `document.elementFromPoint` answers: the element on top at a point of the card. */
let onTop: Element | null = null;
/** The height of the page; the window is 640 px high. */
let pageHeight = 640;

const rect = (box: Box) =>
  ({ ...box, width: box.right - box.left, height: box.bottom - box.top }) as DOMRect;
const at = (top: number, bottom: number, left = 16, right = 344): Box => ({
  top,
  left,
  right,
  bottom,
});

/**
 * The deck as the play reads it, in a frame 640 px high: the card from 68 to 400 px with its picture, two names and the facts, the
 * row of decision buttons of 113 px from 424 to 537 px, 24 px under the card. A click on "Wünschen" brings the next card (another
 * name) or, for a refusal, the alert; the defaults pass.
 */
function deck(options: { refused?: boolean; onWish?: () => void } = {}) {
  const canvas = document.createElement("div");
  const frame = document.createElement("div");
  const card = document.createElement("article");
  const figure = document.createElement("figure");
  const picture = document.createElement("div");
  const name = document.createElement("h2");
  const latin = document.createElement("p");
  const facts = document.createElement("ul");
  const hidden = document.createElement("div");
  const under = document.createElement("article");
  const row = document.createElement("div");
  const wish = document.createElement("button");
  const alert = document.createElement("p");
  figure.setAttribute("data-card-picture", "");
  row.setAttribute("data-decision-row", "");
  frame.setAttribute("data-page-frame", "");
  hidden.setAttribute("aria-hidden", "true");
  alert.setAttribute("role", "alert");
  name.textContent = "Echte Aloe";
  wish.textContent = "Wünschen";
  figure.append(picture);
  card.append(figure, name, latin, facts);
  hidden.append(under);
  row.append(wish);
  frame.append(hidden, card, row);
  canvas.append(frame);
  document.body.append(canvas);
  wish.addEventListener("click", () => {
    if (options.refused) frame.append(alert);
    else name.textContent = "Gummibaum";
    options.onWish?.();
  });
  boxes.set(frame, at(0, 640, 0, 360));
  boxes.set(card, at(68, 400));
  boxes.set(picture, at(80, 176, 116, 244));
  boxes.set(name, at(200, 228));
  boxes.set(latin, at(232, 252));
  boxes.set(facts, at(300, 360));
  boxes.set(under, at(76, 600));
  boxes.set(row, at(424, 537));
  boxes.set(alert, at(200, 260));
  onTop = name;
  return { canvas, card, name, row, alert, wish };
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rect(boxes.get(this) ?? ZERO);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const box = boxes.get(this);
    return (laidOut && box ? [rect(box)] : []) as unknown as DOMRectList;
  });
  Object.defineProperty(document, "elementFromPoint", {
    value: () => onTop,
    configurable: true,
  });
  Object.defineProperty(document.documentElement, "scrollHeight", {
    configurable: true,
    get: () => pageHeight,
  });
  // jsdom loads no fonts: `settle` waits for `document.fonts.ready` and two animation frames, which run at once here.
  Object.defineProperty(document, "fonts", {
    value: { ready: Promise.resolve() },
    configurable: true,
  });
  vi.stubGlobal("innerHeight", 640);
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    frame(0);
    return 0;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(document, "elementFromPoint");
  Reflect.deleteProperty(document.documentElement, "scrollHeight");
  boxes.clear();
  laidOut = true;
  onTop = null;
  pageHeight = 640;
  document.body.replaceChildren();
});

describe("US-ENT-01 the Entdecken deck fits the window of a phone: the play measures", () => {
  it("US-ENT-01 without layout (jsdom) the play returns before its first measure and presses nothing", async () => {
    laidOut = false;
    const { canvas, name } = deck();
    await expect(judgeDeckFits(canvas)).resolves.toBeUndefined();
    expect(name.textContent).toBe("Echte Aloe");
  });

  it("US-ENT-01 a page that does not scroll, with nothing over the card, passes before and after a decision", async () => {
    const { canvas, name } = deck();
    await expect(judgeDeckFits(canvas, { width: 360 })).resolves.toBeUndefined();
    expect(name.textContent).toBe("Gummibaum");
  });

  it("US-ENT-01 a page that is higher than the window fails", async () => {
    const { canvas } = deck();
    pageHeight = 660;
    await expect(judgeDeckFits(canvas)).rejects.toThrow(
      "play: the page does not scroll before a decision: it is 20 px higher than the window of 640 px",
    );
  });

  it("US-ENT-01 a page that scrolls only after the decision fails too", async () => {
    const { canvas } = deck({ onWish: () => void (pageHeight = 700) });
    await expect(judgeDeckFits(canvas)).rejects.toThrow(
      "play: the page does not scroll after a decision",
    );
  });

  it("US-ENT-01 something that lies over the next card fails", async () => {
    const line = document.createElement("div");
    const { canvas } = deck({ onWish: () => void (onTop = line) });
    await expect(judgeDeckFits(canvas)).rejects.toThrow(
      "play: nothing lies over the card after a decision",
    );
  });

  it("US-ENT-01 a story that names another width than its frame fails", async () => {
    const { canvas } = deck();
    await expect(judgeDeckFits(canvas, { width: 390 })).rejects.toThrow(
      "play: the story runs at 390 px wide, the page frame is 360 px wide",
    );
  });

  it("US-ENT-01 the refusal card passes while the page does not scroll and its reason stands above 'Weiter'", async () => {
    const { canvas } = deck({ refused: true });
    await expect(judgeRefusalFits(canvas)).resolves.toBeUndefined();
  });

  it("US-ENT-01 a reason below the button 'Weiter' fails", async () => {
    const { canvas, alert } = deck({ refused: true });
    boxes.set(alert, at(500, 560));
    await expect(judgeRefusalFits(canvas)).rejects.toThrow(
      "play: the reason of the refusal stands above the button 'Weiter'",
    );
  });
});
