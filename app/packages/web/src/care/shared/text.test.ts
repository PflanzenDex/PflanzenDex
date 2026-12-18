import { describe, expect, it } from "vitest";
import { UNKNOWN, MASS_NAME, massName } from "./text";

describe("FR-BES-22 the growth measure names of care", () => {
  it("FR-BES-22 names the leaf length next to the other growth measures; a missing measure stays unknown (P-08)", () => {
    expect(MASS_NAME.leaf_length).toBe("Blattlänge");
    expect(massName("leaf_length")).toBe("Blattlänge");
    expect(massName("height")).toBe("Höhe");
    expect(massName(null)).toBe(UNKNOWN);
  });
});
