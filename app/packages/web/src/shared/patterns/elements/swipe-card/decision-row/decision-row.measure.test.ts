// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "@/shared/testing/story-frame/table-measure";
import { judgeCardAboveRow } from "./decision-row.measure";

// US-QS-15 (issue 3072): the measure of a card front on a short phone window, run against the boxes this test sets. jsdom has no
// layout; the browser run of the conformance judges the real boxes (`ShortWindowLongestCard` of both decks).

const ZERO: Box = { top: 0, left: 0, right: 0, bottom: 0 };
const boxes = new Map<Element, Box>();
const at = (top: number, bottom: number, left = 16, right = 344): Box => ({
  top,
  left,
  right,
  bottom,
});

/** A card front with its picture (128 x 96 px), two names and the facts; the decision row starts at 468 px. */
function front() {
  const card = document.createElement("article");
  const figure = document.createElement("figure");
  const picture = document.createElement("div");
  const name = document.createElement("h2");
  const latin = document.createElement("p");
  const facts = document.createElement("ul");
  const row = document.createElement("div");
  figure.setAttribute("data-card-picture", "");
  name.textContent = "Echte Aloe";
  latin.textContent = "Aloe vera";
  facts.textContent = "Lichtzone 3";
  figure.append(picture);
  card.append(figure, name, latin, facts);
  document.body.append(card, row);
  boxes.set(picture, at(200, 296, 116, 244));
  boxes.set(name, at(310, 338));
  boxes.set(latin, at(342, 362));
  boxes.set(facts, at(380, 440));
  boxes.set(row, at(468, 581));
  return { card, row, picture, facts };
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const box = boxes.get(this) ?? ZERO;
    return { ...box, width: box.right - box.left, height: box.bottom - box.top } as DOMRect;
  });
  vi.stubGlobal("innerHeight", 640);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  boxes.clear();
  document.body.replaceChildren();
});

describe("US-QS-15 · the card front on a short phone window: the measure (issue 3072)", () => {
  it("US-QS-15 names and facts above the decision row and a 4:3 picture of 128 px pass", () => {
    const { card, row } = front();
    expect(() => judgeCardAboveRow(card, row)).not.toThrow();
  });

  it("US-QS-15 facts that end below the top of the decision row fail and are named", () => {
    const { card, row, facts } = front();
    boxes.set(facts, at(430, 490));
    expect(() => judgeCardAboveRow(card, row)).toThrow(
      'play: the names and facts stand above the decision row: "Lichtzone 3" ends at 490 px, the row starts at 468 px',
    );
  });

  it("US-QS-15 a picture narrower than 120 px fails: a picture is never a strip", () => {
    const { card, row, picture } = front();
    boxes.set(picture, at(200, 275, 130, 230));
    expect(() => judgeCardAboveRow(card, row)).toThrow(
      "play: the picture stays a 4:3 box at least 120 px wide: it is 100 x 75 px",
    );
  });

  it("US-QS-15 a picture that is no 4:3 box fails", () => {
    const { card, row, picture } = front();
    boxes.set(picture, at(200, 240, 116, 244));
    expect(() => judgeCardAboveRow(card, row)).toThrow("it is 128 x 40 px");
  });

  it("US-QS-15 the measure is for short windows only: from 780 px on it refuses to judge", () => {
    const { card, row } = front();
    vi.stubGlobal("innerHeight", 780);
    expect(() => judgeCardAboveRow(card, row)).toThrow(
      "play: the story runs in a window lower than 780 px: it is 780 px high",
    );
  });
});
