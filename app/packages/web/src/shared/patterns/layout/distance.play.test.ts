// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { blocksOf, checkColumn, checkRows, spaceBelow } from "./distance.play";

/** An element with a box at `top` to `top + height` and `left` to `left + width`: jsdom has no layout of its own. */
function box(top: number, height: number, left = 0, width = 100): HTMLElement {
  const element = document.createElement("div");
  element.dataset["block"] = "";
  const rect = { top, left, bottom: top + height, right: left + width, width, height };
  element.getBoundingClientRect = () => rect as DOMRect;
  element.getClientRects = () => [rect] as unknown as DOMRectList;
  return element;
}

describe("US-QS-15 · the measure of the distances between the blocks of a layout story", () => {
  it("US-QS-15 · blocksOf reads the marked blocks in page order and fails when there are fewer than two", () => {
    const canvas = document.createElement("div");
    canvas.append(box(0, 10), document.createElement("p"), box(20, 10));
    expect(blocksOf(canvas)).toHaveLength(2);
    expect(() => blocksOf(document.createElement("div"))).toThrow(
      "play: the story marks two blocks",
    );
  });

  it("US-QS-15 · spaceBelow is the free space between two boxes in px", () => {
    expect(spaceBelow(box(0, 10), box(22, 10))).toBe(12);
  });

  it("US-QS-15 · checkColumn passes on the expected distance and names the measured one otherwise", () => {
    const blocks = [box(0, 10), box(34, 10), box(68, 10)];
    expect(() => checkColumn(blocks, 24, "the sections")).not.toThrow();
    expect(() => checkColumn(blocks, 12, "the sections")).toThrow(
      "play: the sections are 24 px apart, not 12 px",
    );
  });

  it("US-QS-15 · checkColumn passes without a layout, as in jsdom", () => {
    const blocks = [document.createElement("div"), document.createElement("div")];
    expect(() => checkColumn(blocks, 24, "the sections")).not.toThrow();
  });

  it("US-QS-15 · checkRows judges the distance beside each other and between the lines of a wrapped row", () => {
    const wrapped = [box(0, 44, 0, 100), box(0, 44, 108, 100), box(52, 44, 0, 100)];
    expect(() => checkRows(wrapped, 8, "the buttons")).not.toThrow();
    const wide = [box(0, 44, 0, 100), box(0, 44, 116, 100), box(52, 44, 0, 100)];
    expect(() => checkRows(wide, 8, "the buttons")).toThrow(
      "play: the buttons are 16 px apart beside each other, not 8 px",
    );
    const tall = [box(0, 44, 0, 100), box(0, 44, 108, 100), box(56, 44, 0, 100)];
    expect(() => checkRows(tall, 8, "the buttons")).toThrow(
      "play: the lines of the buttons are 12 px apart, not 8 px",
    );
  });

  it("US-QS-15 · checkRows fails on a row that does not wrap, and passes without a layout", () => {
    expect(() => checkRows([box(0, 44), box(0, 44, 108)], 8, "the buttons")).toThrow(
      "play: the buttons wrap to a second line",
    );
    const bare = [document.createElement("div"), document.createElement("div")];
    expect(() => checkRows(bare, 8, "the buttons")).not.toThrow();
  });
});
