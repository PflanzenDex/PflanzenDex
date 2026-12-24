import { describe, expect, it } from "vitest";
import { legacySpeciesSheet } from "./species-address";

describe("US-POK-09 the former address of the species layer", () => {
  it("US-POK-09 names the species and keeps the other parts of the list address", () => {
    expect(legacySpeciesSheet("/collection", "?view=species&sheet=species-Aloe%20vera")).toEqual({
      latin: "Aloe vera",
      list: "?view=species",
    });
    expect(legacySpeciesSheet("/collection", "?sheet=species-Aloe+vera")).toEqual({
      latin: "Aloe vera",
      list: "",
    });
  });

  it("US-POK-09 every other address is none", () => {
    expect(legacySpeciesSheet("/collection", "?view=species")).toBeNull();
    expect(legacySpeciesSheet("/collection", "?sheet=filter")).toBeNull();
    expect(legacySpeciesSheet("/collection", "?sheet=species-")).toBeNull();
    expect(legacySpeciesSheet("/discover", "?sheet=species-Aloe%20vera")).toBeNull();
  });
});
