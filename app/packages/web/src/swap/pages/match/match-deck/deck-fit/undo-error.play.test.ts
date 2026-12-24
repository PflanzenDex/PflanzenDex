// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import table from "../../../../swap.de.json";
import { OWNER } from "./deck-fit.frame";
import { judgeUndoError } from "./undo-error.play";

// US-TAU-02 (issue 3002): the measures of the play of the error of a refused undo, run against the boxes this test sets. jsdom has
// no layout, so the story test returns before the first measure (deck-fit.stories.test.tsx). Here `getBoundingClientRect` and
// `getClientRects` report a box for each element, `elementFromPoint` returns the topmost element whose box holds the point and
// `scrollTo` is recorded; the browser run of the conformance judges the real boxes.

const t = texts(table);
const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };

const boxes = new Map<Element, Box>();
/** The elements that lie over the banner, topmost first. */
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
 * the card, the press on that button adds the error banner. The banner (460 to 520 px) ends above the decision row of 113 px (527
 * to 640 px) and its three buttons; nothing lies over it.
 */
function deck() {
  const canvas = document.createElement("div");
  const frame = document.createElement("div");
  const card = document.createElement("article");
  const name = document.createElement("h2");
  const byline = document.createElement("p");
  const line = document.createElement("div");
  const undo = document.createElement("button");
  const banner = document.createElement("div");
  const row = document.createElement("div");
  const [no, later, yes] = [t("stamp.no"), t("stamp.later"), t("stamp.yes")].map(button) as [
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  card.setAttribute("aria-labelledby", "match-title");
  name.id = "match-title";
  byline.textContent = t("card.byline", { name: OWNER });
  line.setAttribute("data-result-line", "");
  banner.setAttribute("role", "alert");
  row.setAttribute("data-decision-row", "");
  card.append(name, byline);
  row.append(yes, no, later);
  frame.append(card, line, row);
  canvas.append(frame);
  document.body.append(canvas);
  yes.addEventListener("click", () => line.append(undo));
  undo.addEventListener("click", () => frame.append(banner));
  boxes.set(card, at(68, 344));
  boxes.set(banner, { top: 460, left: 16, right: 344, bottom: 520 });
  boxes.set(line, at(76, 120));
  boxes.set(row, at(527, 640));
  boxes.set(yes, at(536, 580));
  for (const element of [no, later]) boxes.set(element, at(588, 632));
  return { canvas, line, banner, row, no, yes };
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

describe("US-TAU-02 · the error of a refused undo of a Yes stands above the pinned decision row: the play measures", () => {
  it("US-TAU-02 without layout (jsdom) the play returns before it presses a button", async () => {
    laidOut = false;
    const { canvas, line } = deck();
    await expect(judgeUndoError(canvas)).resolves.toBeUndefined();
    expect(line.querySelector("button")).toBeNull();
  });

  it("US-TAU-02 a banner that stands whole in the window, uncovered, above the row and its buttons passes at the top and at the end", async () => {
    const { canvas } = deck();
    await expect(judgeUndoError(canvas)).resolves.toBeUndefined();
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([
      [0, 0],
      [0, 1200],
      [0, 0],
    ]);
  });

  it("US-TAU-02 a banner whose lower part lies under the decision row fails and names the edge and the scroll position", async () => {
    const { canvas, banner } = deck();
    const row = document.createElement("div");
    boxes.set(row, at(523, 640));
    covers = [row];
    boxes.set(banner, { top: 483, left: 16, right: 344, bottom: 557 });
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the lower edge of the banner is covered at scroll 0: it spans 483 to 557 px",
    );
  });

  it("US-TAU-02 a banner that ends below the window fails", async () => {
    const { canvas, banner } = deck();
    boxes.set(banner, { top: 600, left: 16, right: 344, bottom: 672 });
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the banner is in the window at scroll 0: it spans 600 to 672 px of 640 px",
    );
  });

  it("US-TAU-02 a banner that reaches into the decision row fails", async () => {
    const { canvas, banner } = deck();
    boxes.set(banner, { top: 490, left: 16, right: 344, bottom: 562 });
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the banner ends above the decision row at scroll 0: it ends at 562 px, the decision row starts at 527 px",
    );
  });

  it("US-TAU-02 a banner that reaches into a decision button fails and names the button", async () => {
    const { canvas, no, row } = deck();
    boxes.set(row, at(600, 713));
    boxes.set(no, at(500, 548));
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      `play: the banner ends above the button ${t("stamp.no")} at scroll 0: it ends at 520 px, the button ${t("stamp.no")} starts at 500 px`,
    );
  });

  it("US-TAU-02 issue 3072 an error that makes the decision row higher fails: the banner takes no room of the row", async () => {
    const { canvas, row } = deck();
    boxes.set(row, at(467, 640));
    await expect(judgeUndoError(canvas)).rejects.toThrow(
      "play: the error takes no height of the decision row at scroll 0: it is 173 px high, not 113 px",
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
