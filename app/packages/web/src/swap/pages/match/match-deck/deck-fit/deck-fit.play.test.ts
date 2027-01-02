// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../../../swap.de.json";
import { OWNER } from "./deck-fit.frame";
import { judgeDeckFit, judgeNoSidewaysOverflow } from "./deck-fit.play";
import { judgeDeckFits, judgeRefusalFits } from "./deck-no-scroll.play";

// US-QS-15, US-TAU-01 (issue 2637): the measures of the card play, run against the boxes this test sets. jsdom has no layout, so
// the story test returns before the first measure (deck-fit.stories.test.tsx). Here `getBoundingClientRect` and
// `getClientRects` report a box for each element and the scroll sizes are set on the elements; the browser run of the
// conformance judges the real boxes.

const t = texts(table);
const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };

const boxes = new Map<Element, Box>();
/** The font size of an element as the style reports it: "32px" for the card of 200 % text, else the normal "16px". */
const fonts = new Map<Element, string>();
/** False: the elements report no client rects, as in jsdom (no layout). */
let laidOut = true;

const rect = (box: Box) =>
  ({
    ...box,
    x: box.left,
    y: box.top,
    width: box.right - box.left,
    height: box.bottom - box.top,
  }) as DOMRect;

const at = (top: number, bottom: number): Box => ({ top, left: 0, right: 360, bottom });

const sizeOf = (element: Element, scrollHeight: number, clientHeight: number) => {
  Object.defineProperty(element, "scrollHeight", { value: scrollHeight, configurable: true });
  Object.defineProperty(element, "clientHeight", { value: clientHeight, configurable: true });
};

type Deck = {
  canvas: HTMLElement;
  frame: HTMLElement;
  card: HTMLElement;
  name: HTMLElement;
  byline: HTMLElement;
  /** The pinned decision row of 113 px (issue 3072). */
  row: HTMLElement;
  /** The buttons "Ablehnen", "Später" and "Anfragen" as the play names them. */
  buttons: HTMLButtonElement[];
  no: HTMLButtonElement;
  later: HTMLButtonElement;
  yes: HTMLButtonElement;
};

function button(label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.setAttribute("aria-label", `${label}: Echte Aloe von Ben`);
  return element;
}

/**
 * The deck as the play reads it, in a frame 640 px high: the card from 68 to 344 px with its name and its byline, the decision row
 * of 113 px from 368 to 481 px, 24 px below it, with "Anfragen" on its own line and "Ablehnen" and "Später" below. The default boxes
 * and sizes pass the play at the normal text size: the frame does not scroll. `scrolls` makes the frame the one of 200 % text: its
 * content is higher than its box, and the buttons stand where 200 % text puts them.
 */
function deck(scrolls = false): Deck {
  const canvas = document.createElement("div");
  const frame = document.createElement("div");
  const card = document.createElement("article");
  const name = document.createElement("h2");
  const byline = document.createElement("p");
  const row = document.createElement("div");
  const [no, later, yes] = [t("stamp.no"), t("stamp.later"), t("stamp.yes")].map(button) as [
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  const buttons = [no, later, yes];
  card.setAttribute("aria-labelledby", "match-title");
  name.id = "match-title";
  byline.textContent = t("card.byline", { name: OWNER });
  row.setAttribute("data-decision-row", "");
  card.append(name, byline);
  row.append(yes, no, later);
  frame.append(card, row);
  canvas.append(frame);
  document.body.append(canvas);
  boxes.set(frame, at(0, 640));
  boxes.set(card, at(68, 344));
  boxes.set(name, at(183, 210));
  boxes.set(byline, at(238, 258));
  boxes.set(row, at(368, 481));
  boxes.set(yes, at(377, 421));
  for (const element of [no, later]) boxes.set(element, at(429, 473));
  sizeOf(card, 276, 276);
  if (scrolls) sizeOf(frame, 1177, 496);
  else sizeOf(frame, 568, 568);
  fonts.set(card, scrolls ? "32px" : "16px");
  return { canvas, frame, card, name, byline, row, buttons, no, later, yes };
}

/**
 * The boxes of the deck at 200 % text on a 360 x 640 px phone, as the browser measured them: the card is as high as its content
 * (92 to 647.5 px), the buttons stand one under the other below it, out of the frame until the frame scrolls to them (the stub
 * of `scrollIntoView` moves a button into the frame).
 */
function atLargeText({ card, name, byline, row, buttons }: Deck): void {
  fonts.set(card, "32px");
  boxes.set(card, at(92, 647.5));
  boxes.set(name, at(180, 220));
  boxes.set(byline, at(250, 290));
  sizeOf(card, 555, 555);
  boxes.set(row, at(663, 870));
  buttons.forEach((button, row) => boxes.set(button, at(705 + row * 64, 753 + row * 64)));
  vi.mocked(Element.prototype.scrollIntoView).mockImplementation(function (this: Element) {
    boxes.set(this, at(100, 148));
  });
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
      ({ fontSize: fonts.get(element) ?? "16px" }) as unknown as CSSStyleDeclaration,
  );
  // jsdom has no `scrollIntoView`: the stub leaves every box where it is.
  Element.prototype.scrollIntoView = vi.fn();
  // The window the play shows a button in: 640 px, the height of the phone of these boxes.
  vi.stubGlobal("innerHeight", 640);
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
  fonts.clear();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  boxes.clear();
  laidOut = true;
  document.body.replaceChildren();
});

describe("US-QS-15 · US-TAU-01 · the card of the match deck: the play measures", () => {
  it("US-QS-15 without layout (jsdom) the play returns before its first measure", async () => {
    laidOut = false;
    const { canvas } = deck();
    await expect(judgeDeckFit(canvas, "large")).resolves.toBeUndefined();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("US-QS-15 normal text passes: the card is as high as its content, the 113 px row stands 24 px below it (issue 2777, 3072)", async () => {
    const { canvas } = deck();
    await expect(judgeDeckFit(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-QS-15 normal text: every button scrolls into view", async () => {
    const { canvas, buttons } = deck();
    await judgeDeckFit(canvas, "normal");
    const scrolled = vi.mocked(Element.prototype.scrollIntoView);
    expect(scrolled).toHaveBeenCalledTimes(3);
    expect(scrolled.mock.instances).toEqual(buttons);
    expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("US-QS-15 US-TAU-01 200 % text passes: the card keeps its content, the buttons follow it, the frame scrolls", async () => {
    const d = deck(true);
    atLargeText(d);
    await expect(judgeDeckFit(d.canvas, "large")).resolves.toBeUndefined();
  });

  it("US-QS-15 US-TAU-01 200 % text: the play waits until the deck follows the text size (issue 2637)", async () => {
    const d = deck(true);
    // The deck still shows the card of the normal size at the root size of 200 %: 568 px high, its content 577 px high.
    fonts.set(d.card, "16px");
    boxes.set(d.card, at(92, 660));
    sizeOf(d.card, 577, 566);
    // The deck follows 80 ms later; a measure before it would fail on the card of the other size.
    setTimeout(() => atLargeText(d), 80);
    await expect(judgeDeckFit(d.canvas, "large")).resolves.toBeUndefined();
  });

  it("US-QS-15 200 % text: a deck that never follows the text size fails and names it", async () => {
    vi.useFakeTimers();
    const { canvas, card } = deck(true);
    fonts.set(card, "16px");
    const run = expect(judgeDeckFit(canvas, "large")).rejects.toThrow(
      "play: the deck follows the large text size did not happen within 2000 ms",
    );
    await vi.advanceTimersByTimeAsync(2100);
    await run;
  });

  it("US-QS-15 normal text: a deck that still shows the 200 % text size fails and names it", async () => {
    vi.useFakeTimers();
    const { canvas, card } = deck();
    fonts.set(card, "32px");
    const run = expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "play: the deck follows the normal text size did not happen within 2000 ms",
    );
    await vi.advanceTimersByTimeAsync(2100);
    await run;
  });

  it("US-TAU-01 200 % text: a card squeezed to 32 px fails", async () => {
    const { canvas, card } = deck(true);
    boxes.set(card, at(68, 100));
    await expect(judgeDeckFit(canvas, "large")).rejects.toThrow(
      "the card is at least 150 px high: it is 32 px (text large)",
    );
  });

  it("US-TAU-01 a card whose content is higher than its box fails", async () => {
    const { canvas, card } = deck();
    sizeOf(card, 555, 276);
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "the card is as high as its content: 555 px of content in 276 px",
    );
  });

  it("US-TAU-01 a card that is 1 px short of its content counts as whole (sub-pixel rounding)", async () => {
    const { canvas, card } = deck();
    sizeOf(card, 277, 276);
    await expect(judgeDeckFit(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-TAU-01 the name below the card fails", async () => {
    const { canvas, name } = deck();
    boxes.set(name, at(350, 380));
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "the name is inside the card: it spans 350 to 380 px, the card 68 to 344 px",
    );
  });

  it("US-TAU-01 the byline above the card fails", async () => {
    const { canvas, byline } = deck();
    boxes.set(byline, at(40, 60));
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "the byline is inside the card: it spans 40 to 60 px, the card 68 to 344 px",
    );
  });

  it("US-QS-15 US-TAU-01 at 200 % text the pinned row may cover the lower card: the play checks only that the row can be reached", async () => {
    const { canvas, no, row } = deck(true);
    boxes.set(row, at(93, 300));
    boxes.set(no, at(141, 189));
    await expect(judgeDeckFit(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-QS-15 a button 1 px over the card edge counts as below it (sub-pixel rounding)", async () => {
    const { canvas, yes } = deck();
    boxes.set(yes, at(343.5, 391.5));
    await expect(judgeDeckFit(canvas, "normal")).resolves.toBeUndefined();
  });

  it("US-QS-15 a button that stays outside the frame after it scrolls fails", async () => {
    const { canvas, later } = deck(true);
    boxes.set(later, at(700, 748));
    await expect(judgeDeckFit(canvas, "large")).rejects.toThrow(
      "the button Später is reachable: scrolled into view it spans 700 to 748 px, the window 0 to 640 px (text large)",
    );
  });

  it("US-QS-15 a button above the frame after it scrolls fails", async () => {
    const { canvas, yes } = deck();
    vi.mocked(Element.prototype.scrollIntoView).mockImplementation(function (this: Element) {
      if (this === yes) boxes.set(this, at(-60, -12));
    });
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "the button Anfragen is reachable: scrolled into view it spans -60 to -12 px, the window 0 to 640 px (text normal)",
    );
  });

  it("US-QS-32 200 % text passes: the page scrolls, the deck is no scroll region of its own", async () => {
    const { canvas, frame } = deck(true);
    sizeOf(frame, 496, 496);
    await expect(judgeDeckFit(canvas, "large")).resolves.toBeUndefined();
  });

  it("US-QS-32 normal text: a deck in a scroll region fails (the page is the one scroll view)", async () => {
    const { canvas, frame } = deck();
    frame.setAttribute("data-scroll-region", "");
    sizeOf(frame, 700, 568);
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "the deck is no scroll region: the page scrolls as one view (text normal)",
    );
  });

  it("US-QS-15 normal text: a row that stands 80 px below the card fails and names the room", async () => {
    const { canvas, row } = deck();
    boxes.set(row, at(424, 537));
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "play: 24 px lie between the card and the decision row (text normal): 80 px do",
    );
  });

  it("US-TAU-02 SG-FEED-05 a row that is 161 px high (something more inside it) fails: the card loses room", async () => {
    const { canvas, row } = deck();
    boxes.set(row, at(368, 529));
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "play: the decision row is 113 px high (text normal): it is 161 px",
    );
  });

  it("US-QS-15 a button that stands above the card's end fails", async () => {
    const { canvas, no } = deck();
    boxes.set(no, at(300, 348));
    await expect(judgeDeckFit(canvas, "normal")).rejects.toThrow(
      "the button Ablehnen is below the card: it starts at 300 px, the card spans 68 to 344 px (text normal)",
    );
  });

  it.each([
    ["the card of the deck", (d: Deck) => d.card.remove()],
    ["the row of decision buttons", (d: Deck) => d.row.replaceWith(...d.row.children)],
    ["the button Ablehnen", (d: Deck) => d.no.remove()],
    ["the name of the card", (d: Deck) => d.name.remove()],
    ["the byline of the card", (d: Deck) => d.byline.remove()],
  ])("US-QS-15 missing %s: the play names it and fails", async (what, remove) => {
    const d = deck();
    remove(d);
    await expect(judgeDeckFit(d.canvas, "normal")).rejects.toThrow(`play: ${what} is missing`);
  });
});

describe("US-QS-15 · US-QS-32 · F-0283 · a name of one long word stays in the card at 200 % text: the play measures", () => {
  /** The widths of the card and of the page, as the browser reports them; the page is as wide as its window by default. */
  const widths = (card: Element, content: number, shown: number, page = [360, 360]) => {
    Object.defineProperty(card, "scrollWidth", { value: content, configurable: true });
    Object.defineProperty(card, "clientWidth", { value: shown, configurable: true });
    Object.defineProperty(document.documentElement, "scrollWidth", {
      value: page[0],
      configurable: true,
    });
    Object.defineProperty(document.documentElement, "clientWidth", {
      value: page[1],
      configurable: true,
    });
  };
  const large = () => {
    const d = deck(true);
    atLargeText(d);
    widths(d.card, 296, 296);
    return d;
  };

  afterEach(() => {
    Reflect.deleteProperty(document.documentElement, "scrollWidth");
    Reflect.deleteProperty(document.documentElement, "clientWidth");
  });

  it("US-QS-15 without layout (jsdom) the play returns before its first measure", async () => {
    laidOut = false;
    const { canvas } = large();
    await expect(judgeNoSidewaysOverflow(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a card whose boxes all end inside it, with no hidden width and no sideways scroll, passes", async () => {
    const { canvas } = large();
    await expect(judgeNoSidewaysOverflow(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a name that ends past the edge of the card fails, names the element and says by how many px", async () => {
    const { canvas, card, name } = large();
    name.textContent = "Kammmarante";
    boxes.set(card, { top: 92, left: 16, right: 328, bottom: 647.5 });
    boxes.set(name, { top: 180, left: 49, right: 355.4, bottom: 220 });
    await expect(judgeNoSidewaysOverflow(canvas)).rejects.toThrow(
      'play: h2 "Kammmarante" sticks out of the card by 27.4 px (it ends at 355.4 px, the card at 328 px)',
    );
  });

  it("US-QS-32 a box that is 1 px past the edge counts as inside (sub-pixel rounding)", async () => {
    const { canvas, name } = large();
    boxes.set(name, { top: 180, left: 0, right: 361, bottom: 220 });
    await expect(judgeNoSidewaysOverflow(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 an element with no box (hidden) is not measured", async () => {
    const { canvas, byline } = large();
    boxes.set(byline, { top: 0, left: 0, right: 0, bottom: 0 });
    await expect(judgeNoSidewaysOverflow(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a card whose content is wider than its box fails", async () => {
    const { canvas, card } = large();
    widths(card, 330, 296);
    await expect(judgeNoSidewaysOverflow(canvas)).rejects.toThrow(
      "play: the card has no hidden width: 330 px of content in 296 px",
    );
  });

  it("US-QS-32 a page that scrolls sideways fails", async () => {
    const { canvas, card } = large();
    widths(card, 296, 296, [389, 360]);
    await expect(judgeNoSidewaysOverflow(canvas)).rejects.toThrow(
      "play: the page does not scroll sideways: 389 px of content in 360 px",
    );
  });

  it("US-QS-32 the play waits until the deck follows the large text size", async () => {
    const d = large();
    fonts.set(d.card, "16px");
    setTimeout(() => fonts.set(d.card, "32px"), 80);
    await expect(judgeNoSidewaysOverflow(d.canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a deck without its card names what is missing", async () => {
    const d = large();
    d.card.remove();
    await expect(judgeNoSidewaysOverflow(d.canvas)).rejects.toThrow(
      "play: the card of the deck is missing",
    );
  });
});

describe("US-TAU-01 · the match deck on a phone: the fit plays measure (issue 3316)", () => {
  /** The height of the page; the window is 640 px high. */
  let pageHeight = 640;
  /** What `document.elementFromPoint` answers: the element on top at a point of the card. */
  let onTop: Element | null = null;

  beforeEach(() => {
    pageHeight = 640;
    Object.defineProperty(document.documentElement, "scrollHeight", {
      get: () => pageHeight,
      configurable: true,
    });
    document.elementFromPoint = () => onTop;
  });

  afterEach(() => {
    Reflect.deleteProperty(document.documentElement, "scrollHeight");
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  /** The deck with its picture, in a frame 360 px wide; "Anfragen" brings the next card (another name) or the alert. */
  function phone(options: { refused?: boolean; onYes?: () => void } = {}) {
    const d = deck();
    const figure = document.createElement("figure");
    const picture = document.createElement("div");
    const alert = document.createElement("p");
    figure.setAttribute("data-card-picture", "");
    figure.append(picture);
    d.card.prepend(figure);
    d.frame.setAttribute("data-page-frame", "");
    d.name.textContent = "Echte Aloe";
    alert.setAttribute("role", "alert");
    boxes.set(picture, { top: 70, bottom: 166, left: 116, right: 244 });
    boxes.set(alert, at(180, 240));
    d.yes.addEventListener("click", () => {
      if (options.refused) d.frame.append(alert);
      else d.name.textContent = "Gummibaum";
      options.onYes?.();
    });
    onTop = d.name;
    return { ...d, alert };
  }

  it("US-TAU-01 without layout (jsdom) the plays return before their first measure and answer nothing", async () => {
    laidOut = false;
    const onYes = vi.fn();
    const { canvas } = phone({ onYes });
    await expect(judgeDeckFits(canvas, { width: 360 })).resolves.toBeUndefined();
    await expect(judgeRefusalFits(canvas, { width: 360 })).resolves.toBeUndefined();
    expect(onYes).not.toHaveBeenCalled();
  });

  it("US-TAU-01 a deck that fits before and after an answer passes", async () => {
    const onYes = vi.fn();
    const { canvas } = phone({ onYes });
    await expect(judgeDeckFits(canvas, { width: 360 })).resolves.toBeUndefined();
    expect(onYes).toHaveBeenCalledTimes(1);
  });

  it("US-TAU-01 a story that runs at another width than it names fails", async () => {
    const { canvas } = phone();
    await expect(judgeDeckFits(canvas, { width: 390 })).rejects.toThrow(
      "play: the story runs at 390 px wide, the page frame is 360 px wide",
    );
  });

  it("US-TAU-01 a page that is higher than the window fails", async () => {
    const { canvas } = phone();
    pageHeight = 700;
    await expect(judgeDeckFits(canvas)).rejects.toThrow(
      "play: the page does not scroll before an answer: it is 60 px higher than the window of 640 px",
    );
  });

  it("US-TAU-01 a page that scrolls only after the answer fails", async () => {
    const { canvas } = phone({
      onYes: () => {
        pageHeight = 660;
      },
    });
    await expect(judgeDeckFits(canvas)).rejects.toThrow("the page does not scroll after an answer");
  });

  it("US-TAU-02 something that lies over the card fails", async () => {
    const { canvas } = phone();
    onTop = document.createElement("div");
    await expect(judgeDeckFits(canvas)).rejects.toThrow("nothing lies over the card");
  });

  it("US-TAU-01 a byline under the decision row fails", async () => {
    const { canvas, byline } = phone();
    boxes.set(byline, at(360, 390));
    await expect(judgeDeckFits(canvas)).rejects.toThrow("ends at 390 px, the row starts at 368 px");
  });

  it("US-TAU-06 a refusal card above its button, on a page that does not scroll, passes", async () => {
    const { canvas } = phone({ refused: true });
    await expect(judgeRefusalFits(canvas, { width: 360 })).resolves.toBeUndefined();
  });

  it("US-TAU-06 a page that scrolls with the refusal card fails", async () => {
    const { canvas } = phone({
      refused: true,
      onYes: () => {
        pageHeight = 690;
      },
    });
    await expect(judgeRefusalFits(canvas)).rejects.toThrow("with the refusal card");
  });

  it("US-TAU-06 a reason that reaches under the button fails", async () => {
    const { canvas, alert } = phone({ refused: true });
    boxes.set(alert, at(300, 420));
    await expect(judgeRefusalFits(canvas)).rejects.toThrow(
      "the reason of the refusal stands above the button 'Weiter'",
    );
  });
});
