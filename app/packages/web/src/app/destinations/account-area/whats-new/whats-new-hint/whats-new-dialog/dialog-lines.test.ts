import { describe, expect, it } from "vitest";
import type { Area, Kind, ParsedLine } from "../../news-lines.mjs";
import { DIALOG_MAX, dialogLines } from "./dialog-lines";

const make = (
  line: string,
  kind: Kind,
  highlight = false,
  area: Area = "Sammlung",
): ParsedLine => ({
  line,
  area,
  kind,
  highlight,
});
const texts = (lines: readonly ParsedLine[]) => lines.map((line) => line.line);

describe("US-QS-27 the dialog shows at most three highlights of the unseen batch", () => {
  it("US-QS-27 shows at most three lines", () => {
    expect(DIALOG_MAX).toBe(3);
    const batch = Array.from({ length: 8 }, (_, i) => make(`F${i}`, "feature"));
    expect(dialogLines(batch)).toHaveLength(3);
  });

  it("US-QS-27 shows the marked features first, in display order", () => {
    const batch = [
      make("F1", "feature"),
      make("M1", "feature", true),
      make("F2", "feature"),
      make("M2", "feature", true),
    ];
    expect(texts(dialogLines(batch))).toEqual(["M1", "M2", "F1"]);
  });

  it("US-QS-27 fills up to three with the newest features that carry no mark, after the marked ones", () => {
    const batch = [
      make("F1", "feature"),
      make("F2", "feature"),
      make("M1", "feature", true),
      make("F3", "feature"),
    ];
    expect(texts(dialogLines(batch))).toEqual(["M1", "F1", "F2"]);
  });

  it("US-QS-27 with more than three marked features shows the first three in display order", () => {
    const batch = ["M1", "M2", "M3", "M4"].map((line) => make(line, "feature", true));
    expect(texts(dialogLines(batch))).toEqual(["M1", "M2", "M3"]);
  });

  it("US-QS-27 shows the newest three features when none is marked", () => {
    const batch = ["F1", "F2", "F3", "F4"].map((line) => make(line, "feature"));
    expect(texts(dialogLines(batch))).toEqual(["F1", "F2", "F3"]);
  });

  it("US-QS-27 never shows a fix, not even to fill up", () => {
    const batch = [make("X1", "fix"), make("F1", "feature"), make("X2", "fix")];
    expect(texts(dialogLines(batch))).toEqual(["F1"]);
  });

  it("US-QS-27 a mark on a fix does not count: only features are highlights", () => {
    const batch = [make("X1", "fix", true), make("F1", "feature")];
    expect(texts(dialogLines(batch))).toEqual(["F1"]);
  });

  it("US-QS-27 shows nothing when the batch holds no feature, so the dialog can say so", () => {
    expect(dialogLines([make("X1", "fix"), make("X2", "fix")])).toEqual([]);
    expect(dialogLines([])).toEqual([]);
  });
});
