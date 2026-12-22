// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../../../swap.de.json";
import { judgeResultOverCard } from "./result-over-card.play";

// US-TAU-02, US-QS-15 (issue 3072): the measures of the play of an answered card of the match deck, run against the boxes this
// test sets. jsdom has no layout, so the story test returns before the first measure (deck-fit.stories.test.tsx). Here
// `getBoundingClientRect` and `getClientRects` report a box for each element and `elementFromPoint` returns the button
// "Rückgängig" where its box holds the point; the browser run judges the real boxes.

const t = texts(table);
const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };

const boxes = new Map<Element, Box>();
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

/** A button of a decision, named as the deck names it. */
function button(label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.setAttribute("aria-label", `${label}: Echte Aloe von Ben`);
  return element;
}

/**
 * The deck of a phone: the card (68 to 468 px), the decision row of 113 px 24 px under it (492 to 605 px). The press on a
 * decision puts the line with "Rückgängig" (76 to 120 px) over the top of the card, after "Ablehnen" with the notice of the
 * answer in it; its button is 44 x 100 px.
 */
function deck() {
  const canvas = document.createElement("div");
  const card = document.createElement("article");
  const line = document.createElement("p");
  const undo = document.createElement("button");
  const row = document.createElement("div");
  const [no, yes] = [t("stamp.no"), t("stamp.yes")].map(button) as [
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  card.setAttribute("aria-labelledby", "match-title");
  line.setAttribute("data-result-line", "");
  row.setAttribute("data-decision-row", "");
  undo.textContent = t("match.undo");
  line.append(undo);
  row.append(yes, no);
  canvas.append(card, row);
  document.body.append(canvas);
  const notice = document.createElement("p");
  notice.setAttribute("role", "status");
  no.addEventListener("click", () => line.prepend(notice));
  for (const element of [no, yes]) element.addEventListener("click", () => canvas.append(line));
  boxes.set(card, { top: 68, left: 16, right: 344, bottom: 468 });
  boxes.set(row, { top: 492, left: 0, right: 360, bottom: 605 });
  boxes.set(line, { top: 76, left: 24, right: 336, bottom: 120 });
  boxes.set(undo, { top: 76, left: 200, right: 300, bottom: 120 });
  return { canvas, card, line, row, undo, no, notice };
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rect(boxes.get(this) ?? ZERO);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const box = boxes.get(this);
    return (laidOut && box ? [rect(box)] : []) as unknown as DOMRectList;
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true,
    value: (x: number, y: number) =>
      Array.from(document.querySelectorAll("button")).find((element) => {
        const box = boxes.get(element) ?? ZERO;
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      }) ?? null,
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
  boxes.clear();
  laidOut = true;
  document.body.replaceChildren();
});

describe("US-TAU-02 · an answer lies over the card and moves nothing: the play measures (issue 3072)", () => {
  it("US-TAU-02 without layout (jsdom) the play returns before it presses a button", async () => {
    laidOut = false;
    const { canvas, line } = deck();
    await expect(judgeResultOverCard(canvas, "yes")).resolves.toBeUndefined();
    expect(line.isConnected).toBe(false);
  });

  it.each(["yes", "no"] as const)(
    "US-TAU-02 after %s the line over the card with an uncovered Rückgängig passes",
    async (answer) => {
      const { canvas, line } = deck();
      await expect(judgeResultOverCard(canvas, answer)).resolves.toBeUndefined();
      expect(line.isConnected).toBe(true);
    },
  );

  it("US-QS-15 a decision row that is not 24 px under the card fails", async () => {
    const { canvas, row } = deck();
    boxes.set(row, { top: 548, left: 0, right: 360, bottom: 661 });
    await expect(judgeResultOverCard(canvas, "yes")).rejects.toThrow(
      "play: 24 px lie between the card and the decision row before the answer: 80 px do",
    );
  });

  /** The press moves the card and the row 48 px down, as a block of 40 px above the card does. */
  function pushedDown() {
    const parts = deck();
    const { canvas, card, line, row, undo } = parts;
    for (const element of Array.from(row.querySelectorAll("button"))) {
      element.addEventListener("click", () => {
        boxes.set(card, { top: 116, left: 16, right: 344, bottom: 516 });
        boxes.set(row, { top: 540, left: 0, right: 360, bottom: 653 });
        boxes.set(line, { top: 124, left: 24, right: 336, bottom: 168 });
        boxes.set(undo, { top: 124, left: 200, right: 300, bottom: 168 });
      });
    }
    return { canvas };
  }

  it.each(["yes", "no"] as const)(
    "US-TAU-02 after %s a result that moves the card fails",
    async (answer) => {
      await expect(judgeResultOverCard(pushedDown().canvas, answer)).rejects.toThrow(
        "play: the result takes no room: the card moves by 48 px",
      );
      expect(vi.mocked(window.scrollTo).mock.calls.at(-1)).toEqual([0, 0]);
    },
  );

  it("US-TAU-02 after no a notice that stands above the card, not with Rückgängig, fails", async () => {
    const { canvas, no, notice } = deck();
    no.addEventListener("click", () => canvas.prepend(notice));
    await expect(judgeResultOverCard(canvas, "no")).rejects.toThrow(
      "play: the notice of the answer stands with Rückgängig in the line over the card",
    );
  });

  it("US-TAU-02 a line that stands outside the card fails", async () => {
    const { canvas, line } = deck();
    boxes.set(line, { top: 470, left: 24, right: 336, bottom: 514 });
    await expect(judgeResultOverCard(canvas, "no")).rejects.toThrow(
      "play: the result line lies over the card with the result",
    );
  });

  it("US-TAU-02 a Rückgängig under 44 px fails", async () => {
    const { canvas, undo } = deck();
    boxes.set(undo, { top: 80, left: 200, right: 300, bottom: 112 });
    await expect(judgeResultOverCard(canvas, "yes")).rejects.toThrow(
      "play: Rückgängig is a 44 px target: it is 100 x 32 px (text normal)",
    );
  });
});
