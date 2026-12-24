// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../../../swap.de.json";
import { judgeUndoError } from "./undo-error.play";

// US-TAU-02 (issue 3002): the measures of the play of the error of a refused undo, run against the boxes this test sets. jsdom has
// no layout, so the story test returns before the first measure (deck-fit.stories.test.tsx). Here `getBoundingClientRect` and
// `getClientRects` report a box for each element, `elementFromPoint` returns the topmost element whose box holds the point and
// `scrollTo` is recorded; the browser run of the conformance judges the real boxes.

const t = texts(table);
const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };

const boxes = new Map<Element, Box>();
/** The elements that lie over the refusal card, topmost first. */
let covers: Element[] = [];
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

/** The button of a decision, named as the deck names it. */
function button(label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.setAttribute("aria-label", `${label}: Echte Aloe von Ben`);
  return element;
}

/**
 * The deck of a phone 640 px high with the flow of the play: the press on "Anfragen" opens the result line with "Rückgängig" over
 * the card, the press on that button lays the refusal card (68 to 344 px) on the card of the same height, with its words in the
 * middle, and leaves "Weiter" alone in the decision row of 113 px (527 to 640 px).
 */
function deck() {
  const canvas = document.createElement("div");
  const card = document.createElement("article");
  const line = document.createElement("div");
  const undo = document.createElement("button");
  const refusal = document.createElement("div");
  const words = document.createElement("p");
  const row = document.createElement("div");
  const [no, later, yes] = [t("stamp.no"), t("stamp.later"), t("stamp.yes")].map(button) as [
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  card.setAttribute("aria-labelledby", "match-title");
  line.setAttribute("data-result-line", "");
  refusal.setAttribute("role", "alert");
  row.setAttribute("data-decision-row", "");
  refusal.append(words);
  row.append(yes, no, later);
  canvas.append(card, line, row);
  document.body.append(canvas);
  yes.addEventListener("click", () => line.append(undo));
  undo.addEventListener("click", () => {
    row.replaceChildren(document.createElement("button"));
    canvas.append(refusal);
  });
  boxes.set(card, at(68, 344));
  boxes.set(refusal, at(68, 344));
  boxes.set(words, { top: 190, left: 16, right: 344, bottom: 222 });
  boxes.set(row, at(527, 640));
  return { canvas, line, card, refusal, words, row, undo, yes };
}

beforeEach(() => {
  covers = [];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rect(boxes.get(this) ?? ZERO);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const box = boxes.get(this);
    return (laidOut && box ? [rect(box)] : []) as unknown as DOMRectList;
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  // The window the play shows the banner in: 640 px, the height of the phone of these boxes; the page is 1200 px high.
  vi.stubGlobal("innerHeight", 640);
  Object.defineProperty(document.documentElement, "scrollHeight", {
    value: 1200,
    configurable: true,
  });
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: (x: number, y: number) => {
      const inside = (element: Element) => {
        const box = boxes.get(element) ?? ZERO;
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      };
      return (
        [...covers, ...Array.from(document.querySelectorAll('[role="alert"]'))].find(inside) ?? null
      );
    },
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(document, "elementFromPoint");
  Reflect.deleteProperty(document.documentElement, "scrollHeight");
  boxes.clear();
  laidOut = true;
  document.body.replaceChildren();
});

describe("US-TAU-06 · US-TAU-02 · the refusal of an undone Yes lies on the card: the play measures", () => {
  it("US-TAU-02 without layout (jsdom) the play returns before it presses a button", async () => {
    laidOut = false;
    const { canvas, line } = deck();
    await expect(judgeUndoError(canvas)).resolves.toBeUndefined();
    expect(line.querySelector("button")).toBeNull();
  });

  it("US-TAU-06 a refusal card as high as the card, its words in the window, over a row with Weiter alone passes at the top and at the end", async () => {
    const { canvas } = deck();
    await expect(judgeUndoError(canvas)).resolves.toBeUndefined();
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([
      [0, 0],
      [0, 1200],
      [0, 0],
    ]);
  });

  it("US-TAU-06 a refusal card that is not as high as the card fails and names both boxes", async () => {
    const { canvas, refusal } = deck();
    boxes.set(refusal, at(68, 360));
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the refusal card is as high as the card at scroll 0: it spans 68 to 360 px, the card 68 to 344 px",
    );
  });

  it("US-TAU-06 words below the window fail", async () => {
    const { canvas, words } = deck();
    boxes.set(words, { top: 630, left: 16, right: 344, bottom: 662 });
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the words are in the window at scroll 0: they span 630 to 662 px of 640 px",
    );
  });

  it("US-TAU-06 words with something over them fail", async () => {
    const { canvas } = deck();
    const over = document.createElement("div");
    boxes.set(over, at(180, 240));
    covers = [over];
    await expect(judgeUndoError(canvas)).rejects.toThrow("play: the words are covered at scroll 0");
  });

  it("US-TAU-02 issue 3072 a refusal that makes the decision row higher fails", async () => {
    const { canvas, row } = deck();
    boxes.set(row, at(467, 640));
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the refusal takes no height of the decision row at scroll 0: it is 173 px high, not 113 px",
    );
  });

  it("US-TAU-06 a row that keeps a button that decides fails", async () => {
    const { canvas, row, undo } = deck();
    undo.addEventListener("click", () => row.append(document.createElement("button")));
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the decision row has one button under a refusal, not 2",
    );
  });

  it("US-TAU-02 a deck without the button Anfragen names what is missing", async () => {
    const { canvas, yes } = deck();
    yes.remove();
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      `play: the button ${t("stamp.yes")} is missing`,
    );
  });
});
