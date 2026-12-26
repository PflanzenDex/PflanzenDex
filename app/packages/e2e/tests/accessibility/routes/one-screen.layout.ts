import { expect } from "@playwright/test";
import { test } from "../../../support/display/one-screen/sign-in";
import { layoutFound, overlapsOf } from "../../../support/display/one-screen/judge.layout";
import type { Content, Layout, Short } from "../../../support/display/one-screen/judge.types";

// Self-test of the layout rules of the one-screen gate (US-QS-15, QG-U8; issue 2645, from #2637): pure, no browser. Content boxes
// of the frame do not intersect, and a box is no shorter than its content. Registered from one-screen-self-test.spec.ts.

let owners = 0;
/** A content box of the flow of the page (scope 0); every call is its own owner (a given owner is 1000 or more). */
const box = (el: string, top: number, bottom: number, over: Partial<Content> = {}): Content => ({
  ...{ el, left: 16, right: 344, top, bottom, scope: 0, owner: ++owners, within: [] },
  ...over,
});
const layout = (contents: Content[], short: Short[] = []): Layout => ({ contents, short });
const short = (over: Partial<Short> = {}): Short => ({
  ...{ el: "div", scroll: 278, client: 276, lowest: "p", into: "div" },
  ...over,
});

function overlapTests(): void {
  test("QG-U8 US-QS-15 two lines of different elements that lie over one another fail and name both", () => {
    const found = layoutFound(
      layout([box("h2 Name", 100, 140), box('button "Ablehnen"', 120, 168)]),
    );
    expect(found.map(([rule]) => rule)).toEqual(["layout"]);
    expect(found[0]?.[1]).toContain("h2 Name");
    expect(found[0]?.[1]).toContain('button "Ablehnen"');
    expect(found[0]?.[1]).toContain("328 px x 20 px");
  });

  test("QG-U8 US-QS-15 boxes that stand one under the other, or touch, do not intersect", () => {
    expect(layoutFound(layout([box("p a", 100, 124), box("p b", 124, 148)]))).toEqual([]);
    expect(layoutFound(layout([box("p a", 100, 124), box("p b", 130, 154)]))).toEqual([]);
    const beside = [box("p a", 100, 124, { right: 100 }), box("p b", 100, 124, { left: 100 })];
    expect(layoutFound(layout(beside))).toEqual([]);
  });

  test("QG-U8 US-QS-15 neighbouring lines whose text boxes touch by the leading do not intersect", () => {
    expect(overlapsOf([box("h2 Name", 100, 124), box("p Byline", 120, 140)])).toEqual([]);
    expect(overlapsOf([box("h2 Name", 100, 124), box("p Byline", 118, 140)])).toHaveLength(1);
  });

  test("QG-U8 US-QS-15 a small box that overlaps a large one only at its edge is no overlap, a half covered one is", () => {
    const wide = box("img", 100, 300);
    expect(overlapsOf([wide, box("span a", 296, 320, { right: 60 })])).toEqual([]);
    expect(overlapsOf([wide, box("span b", 280, 320, { right: 60 })])).toHaveLength(1);
  });

  test("QG-U8 US-QS-15 the lines of one text node belong together, and a card does not intersect what it holds", () => {
    const lines = [
      box("p text", 100, 124, { owner: 1007 }),
      box("p text", 112, 136, { owner: 1007 }),
    ];
    expect(layoutFound(layout(lines))).toEqual([]);
    const card = box("article", 100, 300, { owner: 1008 });
    const held = box("h2 Name", 120, 150, { within: [1008] });
    expect(layoutFound(layout([card, held]))).toEqual([]);
    expect(layoutFound(layout([card, box("h2 Name", 120, 150)]))).toHaveLength(1);
  });

  test("QG-U8 US-QS-15 a bar, a layer or a badge lies over the page on purpose: a box of another scope does not count", () => {
    const page = box("p text", 100, 124);
    const bar = box('nav "Heute"', 100, 124, { scope: 1 });
    expect(layoutFound(layout([page, bar]))).toEqual([]);
    const inBar = [box("a one", 100, 124, { scope: 1 }), box("a two", 110, 134, { scope: 1 })];
    expect(layoutFound(layout(inBar))).toHaveLength(1);
  });

  test("QG-U8 US-QS-15 the three largest overlaps are named, the others are counted", () => {
    const stack = [0, 1, 2, 3, 4].map((i) => box(`p line ${i}`, 100 + i, 130 + i));
    const found = layoutFound(layout(stack));
    expect(found).toHaveLength(4);
    expect(found[3]?.[1]).toBe("layout: and 7 more overlaps");
  });
}

function shortTests(): void {
  test("QG-U8 US-QS-15 a box shorter than its content fails and names the box, its content and the box it lies over", () => {
    const wrapper = short({ el: "div.relative", scroll: 553, client: 16, lowest: "article" });
    const found = layoutFound(layout([], [{ ...wrapper, into: "div.border-t" }]));
    expect(found.map(([rule]) => rule)).toEqual(["layout"]);
    expect(found[0]?.[1]).toContain("div.relative is 16 px high around 553 px");
    expect(found[0]?.[1]).toContain("article lies below it, over div.border-t");
    expect(found[0]?.[1]).toContain("data-scroll-region");
  });

  test("QG-U8 US-QS-15 one pixel of rounding is no short box, two pixels are", () => {
    expect(layoutFound(layout([], [short({ scroll: 277 })]))).toEqual([]);
    expect(layoutFound(layout([], [short({ scroll: 278 })]))).toHaveLength(1);
  });

  test("QG-U8 US-QS-15 without layout data nothing is judged, and an empty layout passes", () => {
    expect(layoutFound(undefined)).toEqual([]);
    expect(layoutFound(layout([]))).toEqual([]);
  });
}

/**
 * The match deck at 360x640 with 200 % text, as the gate measured it on the real page before the fix of #2637 (cc062f09): the swipe
 * card (`article`, 205 to 553 px, with its picture, name and byline) lies where the row of the decision buttons "Ablehnen / Später /
 * Anfragen" stands (237 to 446 px), because the wrapper of the card was 16 px high. The fix gives the card its own height, and the row
 * stands below it (`row` is the top of the row).
 */
const deck = (row: number): Contents => {
  const [card, picture, rows] = [1025, 1026, 1029];
  return [
    box("article.grid.w-full", 205, 553, { left: 32, right: 328, owner: card }),
    box("div.relative.aspect-[4/3]", 238, 410, {
      left: 65,
      right: 295,
      owner: picture,
      within: [card],
    }),
    box("h2#match-title.m-0.text-xl", 428, 480, { left: 65, right: 309, within: [card] }),
    box("p.m-0.text-sm", 492, 526, { left: 65, right: 297, within: [card] }),
    box("div.z-10.border-t", row, row + 209, { left: 32, right: 328, owner: rows }),
    ...[24, 88, 152].map((at, i) =>
      box(`button "${["Ablehnen", "Später", "Anfragen"][i]}"`, row + at, row + at + 34, {
        left: 119,
        right: 241,
        within: [rows],
      }),
    ),
  ];
};
type Contents = Content[];

function deckTests(): void {
  test("QG-U8 US-QS-15 #2637 before the fix: the swipe card of the match deck at 200 % text lies under the row of decision buttons and fails", () => {
    const collapsed = short({
      el: 'div.relative.min-h-0 "Auf deiner WunschlisteFe"',
      scroll: 553,
      client: 16,
      lowest: "article.grid.w-full",
      into: "div.z-10.border-t",
    });
    const found = layoutFound(layout(deck(237), [collapsed]));
    expect(found.every(([rule]) => rule === "layout")).toBe(true);
    const text = found.map(([, line]) => line).join("\n");
    expect(text).toContain(
      "article.grid.w-full and div.z-10.border-t lie over one another by 296 px x 209 px",
    );
    expect(text).toContain("is 16 px high around 553 px");
    expect(overlapsOf(deck(237)).length).toBeGreaterThan(3);
  });

  test("QG-U8 US-QS-15 #2637 after the fix: the row of decision buttons stands below the card and passes", () => {
    expect(layoutFound(layout(deck(565)))).toEqual([]);
  });
}

export function layoutSelfTests(): void {
  test.describe("QG-U8 US-QS-15 self-test: content boxes do not intersect", () => {
    overlapTests();
  });
  test.describe("QG-U8 US-QS-15 self-test: a box is as high as its content", () => {
    shortTests();
  });
  test.describe("QG-U8 US-QS-15 self-test: the swipe card of the match deck at 200 % text (#2637)", () => {
    deckTests();
  });
}
