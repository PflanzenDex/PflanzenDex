import { describe, expect, it } from "vitest";
import { linesNeeded } from "./use-chips-fit";

describe("US-QS-15 · SG-LIST-06 the lines a row of chips takes (the decision of `useChipsFit`, issue 1281)", () => {
  it("US-QS-15 chips that fit one line take one line, with the gap between two of them", () => {
    expect(linesNeeded([100, 100, 100], 8, 316)).toBe(1);
    expect(linesNeeded([100, 100, 100], 8, 315)).toBe(2);
  });

  it("US-QS-15 the chips wrap the way a flex row wraps: three lines may be needed where the sum of the widths says two", () => {
    // 160 + 8 + 160 > 300: every chip stands alone, although the widths sum to 480 of 2 x 300.
    expect(linesNeeded([160, 160, 160], 8, 300)).toBe(3);
  });

  it("US-QS-15 one chip wider than the row fits in no number of lines", () => {
    expect(linesNeeded([100, 320], 8, 300)).toBeNull();
  });

  it("US-QS-15 no chips take one line", () => {
    expect(linesNeeded([], 8, 300)).toBe(1);
  });
});
