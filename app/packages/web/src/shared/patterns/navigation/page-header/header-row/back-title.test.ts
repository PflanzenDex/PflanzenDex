import { describe, expect, it } from "vitest";
import { parentTitle } from "./back-title";

describe("US-QS-32 · SG-HEAD-04 the visible title of the parent is read from the name of the way back", () => {
  it("US-QS-32 a name with 'zur' or 'zum' gives the title behind the contraction", () => {
    expect(parentTitle("Zurück zur Sammlung")).toBe("Sammlung");
    expect(parentTitle("Zurück zum Lexikon")).toBe("Lexikon");
  });

  it("US-QS-32 a name with 'zu' gives the title, with or without an article in front of it", () => {
    expect(parentTitle("Zurück zu Freunde")).toBe("Freunde");
    expect(parentTitle("Zurück zu Entdecken")).toBe("Entdecken");
    expect(parentTitle("Zurück zu den Karten")).toBe("Karten");
    expect(parentTitle("Zurück zu dem Plan")).toBe("Plan");
    expect(parentTitle("Zurück zu der Liste")).toBe("Liste");
  });

  it("US-QS-32 a title of several words stays whole", () => {
    expect(parentTitle("Zurück zur Tauschbörse der Freunde")).toBe("Tauschbörse der Freunde");
  });

  it("US-QS-32 a name that names no parent gives none, so the chevron stands alone", () => {
    expect(parentTitle("Zurück")).toBeNull();
    expect(parentTitle("Zurück zu")).toBeNull();
    expect(parentTitle("Zurück zur ")).toBeNull();
    expect(parentTitle("Schließen")).toBeNull();
    expect(parentTitle("Zurückgeben")).toBeNull();
  });
});
