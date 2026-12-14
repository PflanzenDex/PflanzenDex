import { describe, expect, it } from "vitest";
import { keepNumbers } from "./keep-numbers";

describe("US-QS-32 · issue 1988 keepNumbers: a name and its number are one piece (F-0228, SG-TYPE-07)", () => {
  it("US-QS-32 a model 'Grow 100' gets a no-break space, so a line breaks before 'Grow' and never inside it", () => {
    expect(keepNumbers("Beispiel GmbH Grow 100")).toBe("Beispiel GmbH Grow 100");
  });

  it("US-QS-32 a number and its unit stay together: 100 W, 15.000 lx, 12,5 cm, 49,90 €", () => {
    expect(keepNumbers("Leistung 100 W")).toBe("Leistung 100 W");
    expect(keepNumbers("15.000 lx")).toBe("15.000 lx");
    expect(keepNumbers("12,5 cm")).toBe("12,5 cm");
    expect(keepNumbers("49,90 €")).toBe("49,90 €");
  });

  it("US-QS-32 a word that only starts like a unit is left alone, and a text without numbers stays as it is", () => {
    expect(keepNumbers("100 Watt")).toBe("100 Watt");
    expect(keepNumbers("Beispiel GmbH")).toBe("Beispiel GmbH");
    expect(keepNumbers("")).toBe("");
  });
});
