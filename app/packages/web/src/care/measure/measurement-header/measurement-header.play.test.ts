// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import { judgeFactLine } from "./measurement-header.play";

// US-QS-32, SG-FEED-05 (issue 2940): the measures of the play of the fact line, run against the boxes this test sets. jsdom has
// no layout, so the story test returns before the first measure (measurement-header.stories.test.tsx). Here
// `getBoundingClientRect` and `getClientRects` report a box for each element and the scroll sizes are set on the elements; the
// browser run of the conformance judges the real boxes.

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

const at = (top: number, bottom: number): Box => ({ top, left: 0, right: 328, bottom });

const widthOf = (element: Element, content: number, shown: number) => {
  Object.defineProperty(element, "scrollWidth", { value: content, configurable: true });
  Object.defineProperty(element, "clientWidth", { value: shown, configurable: true });
};

type Case = {
  section: HTMLElement;
  block: HTMLElement;
  label: HTMLElement;
  value: HTMLElement;
  link: HTMLElement;
};

/**
 * One case as the frame renders it: a section that holds the fact block, with the label line (0 to 24 px), the value line
 * (28 to 52 px) and the link line (56 to 80 px) in it. The default boxes pass the play: one line each, 328 px wide in 328 px.
 */
function factLine(canvas: HTMLElement, name: string): Case {
  const section = document.createElement("section");
  const block = document.createElement("div");
  const dl = document.createElement("dl");
  const label = document.createElement("dt");
  const value = document.createElement("dd");
  const link = document.createElement("div");
  section.dataset["factLine"] = name;
  link.dataset["slot"] = "history-line";
  dl.append(label, value);
  block.append(dl, link);
  section.append(block);
  canvas.append(section);
  boxes.set(block, at(0, 80));
  boxes.set(label, at(0, 24));
  boxes.set(value, at(28, 52));
  boxes.set(link, at(56, 80));
  widthOf(value, 328, 328);
  widthOf(block, 328, 328);
  return { section, block, label, value, link };
}

/** A canvas with the cases of the name list, each with the default boxes. */
function frame(...names: string[]): { canvas: HTMLElement; cases: Case[] } {
  const canvas = document.createElement("div");
  document.body.append(canvas);
  return { canvas, cases: names.map((name) => factLine(canvas, name)) };
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rect(boxes.get(this) ?? ZERO);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const box = boxes.get(this);
    return (laidOut && box ? [rect(box)] : []) as unknown as DOMRectList;
  });
  // jsdom loads no fonts: `settle` waits for `document.fonts.ready` and two animation frames, which run at once here.
  Object.defineProperty(document, "fonts", {
    value: { ready: Promise.resolve() },
    configurable: true,
  });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
  boxes.clear();
  laidOut = true;
  document.body.replaceChildren();
});

describe("US-QS-32 · issue 2940 · the fact line of the measure sheet: the play measures", () => {
  it("US-QS-32 without layout (jsdom) the play returns before its first measure", async () => {
    laidOut = false;
    const { canvas, cases } = frame("plant 12.5 before", "cutting 12.5 after");
    const [, second] = cases;
    // A shape that would fail with a layout does not matter without one.
    if (second) boxes.set(second.block, at(0, 200));
    await expect(judgeFactLine(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 cases of one height and one link offset pass, whatever the date, the badge or the value", async () => {
    const { canvas } = frame("plant 12.5 before", "plant 12.5 after", "cutting 112.5 before");
    await expect(judgeFactLine(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a fact block of another height fails and names both cases (the old badge row: 28 px more)", async () => {
    const { canvas, cases } = frame("plant 112.5 before", "cutting 112.5 after");
    const [, second] = cases;
    if (second) boxes.set(second.block, at(0, 108));
    await expect(judgeFactLine(canvas)).rejects.toThrow(
      "play: the fact line of cutting 112.5 after is 108 px high, that of plant 112.5 before 80 px",
    );
  });

  it("US-QS-32 a block that is 1 px higher counts as equal (sub-pixel rounding)", async () => {
    const { canvas, cases } = frame("plant 12.5 before", "plant 12.5 after");
    const [, second] = cases;
    if (second) boxes.set(second.block, at(0, 81));
    await expect(judgeFactLine(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a link line that starts lower under the fact line fails and says by how many px", async () => {
    const { canvas, cases } = frame("plant 12.5 before", "plant 12.5 after");
    const [, second] = cases;
    if (second) boxes.set(second.link, at(84, 108));
    await expect(judgeFactLine(canvas)).rejects.toThrow(
      "play: the link line of plant 12.5 after starts 84 px below its fact line, that of plant 12.5 before 56 px",
    );
  });

  it("US-QS-32 a value in two lines fails: it must not wrap, not even in the first case", async () => {
    const { canvas, cases } = frame("cutting 1234.5 before");
    const [only] = cases;
    if (only) boxes.set(only.value, at(28, 76));
    await expect(judgeFactLine(canvas)).rejects.toThrow(
      "play: the value of cutting 1234.5 before stands in one line: it is 48 px high, the label 24 px",
    );
  });

  it("US-QS-32 a value wider than its line fails: it is cut, not wrapped", async () => {
    const { canvas, cases } = frame("plant 1234.5 before");
    const [only] = cases;
    if (only) widthOf(only.value, 352, 328);
    await expect(judgeFactLine(canvas)).rejects.toThrow(
      "play: plant 1234.5 before needs no more room than it has: the value is 352 px wide in 328 px",
    );
  });

  it("US-QS-32 a fact block wider than its frame fails", async () => {
    const { canvas, cases } = frame("cutting 12.5 before");
    const [only] = cases;
    if (only) widthOf(only.block, 360, 328);
    await expect(judgeFactLine(canvas)).rejects.toThrow(
      "play: cutting 12.5 before needs no more room than it has",
    );
  });

  it("US-QS-32 a value that is 1 px wider than its line counts as whole (sub-pixel rounding)", async () => {
    const { canvas, cases } = frame("plant 12.5 before");
    const [only] = cases;
    if (only) widthOf(only.value, 329, 328);
    await expect(judgeFactLine(canvas)).resolves.toBeUndefined();
  });

  it("US-QS-32 a frame with no case names what is missing", async () => {
    const { canvas } = frame();
    await expect(judgeFactLine(canvas)).rejects.toThrow("play: a case of the fact line is missing");
  });

  it.each([
    ["the fact line of a case", (c: Case) => c.block.remove()],
    ["the label line of a case", (c: Case) => c.label.remove()],
    ["the value line of a case", (c: Case) => c.value.remove()],
    ["the link line of a case", (c: Case) => c.link.remove()],
  ])("US-QS-32 missing %s: the play names it and fails", async (what, remove) => {
    const { canvas, cases } = frame("a case");
    const [only] = cases;
    if (only) remove(only);
    await expect(judgeFactLine(canvas)).rejects.toThrow(`play: ${what} is missing`);
  });
});
