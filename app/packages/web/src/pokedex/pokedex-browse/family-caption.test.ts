import { describe, expect, it } from "vitest";
import { familyCaption } from "./family-caption";

describe("US-QS-32 · SG-STATE-06 · SG-FMT-03 the caption of a family names its nouns (F-0142)", () => {
  it("US-QS-32 · F-0142 without a known species count it names the caught species with their noun, no hint about the total (P-08)", () => {
    expect(familyCaption(1, null)).toBe("1 Art");
    expect(familyCaption(12, null)).toBe("12 Arten");
    expect(familyCaption(2, null)).not.toContain("unbekannt");
  });

  it("with a known total it reads 'n von m Arten gefangen'", () => {
    expect(familyCaption(2, 14)).toBe("2 von 14 Arten gefangen");
    expect(familyCaption(1, 1)).toBe("1 von 1 Art gefangen");
  });
});
