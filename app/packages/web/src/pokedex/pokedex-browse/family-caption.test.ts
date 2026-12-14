import { describe, expect, it } from "vitest";
import { familyCaption } from "./family-caption";

describe("US-QS-32 · SG-STATE-06 · SG-FMT-03 the caption of a family names its nouns (F-0142)", () => {
  it("without a known species count it says how many are caught and that the total is unknown (P-08)", () => {
    expect(familyCaption(1, null)).toBe("1 Art gefangen · Artenzahl unbekannt");
    expect(familyCaption(2, null)).toBe("2 Arten gefangen · Artenzahl unbekannt");
  });

  it("with a known total it reads 'n von m Arten gefangen'", () => {
    expect(familyCaption(2, 14)).toBe("2 von 14 Arten gefangen");
    expect(familyCaption(1, 1)).toBe("1 von 1 Art gefangen");
  });
});
