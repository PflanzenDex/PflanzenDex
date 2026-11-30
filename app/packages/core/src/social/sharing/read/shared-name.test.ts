import { describe, expect, it } from "vitest";
import { sharedSpecimenName, UNKNOWN_SPECIES_NAME } from "../index";

// US-SOZ-04, FR-BES-11, owner decision d-198: the name of a specimen as it leaves the account.
describe("US-SOZ-04 FR-BES-11 the name of a shared specimen", () => {
  it("US-SOZ-04 FR-BES-11 the fixed text is 'unbekannte Art'", () => {
    expect(UNKNOWN_SPECIES_NAME).toBe("unbekannte Art");
  });

  it("US-SOZ-04 FR-BES-11 a private proposal gives the fixed text, with and without a marker, never the stored name", () => {
    const plain = { name: "Privatvorschlag", marker: null };
    const marked = { name: "Privatvorschlag – M1", marker: "M1" };
    expect(sharedSpecimenName(plain, null)).toBe(UNKNOWN_SPECIES_NAME);
    expect(sharedSpecimenName(marked, null)).toBe(UNKNOWN_SPECIES_NAME);
  });

  it("US-SOZ-04 DM-BES-03 an approved species with a marker gives the species name alone, the marker never leaves", () => {
    const marked = { name: "Zebra-Haworthie – M1", marker: "M1" };
    expect(sharedSpecimenName(marked, "Zebra-Haworthie")).toBe("Zebra-Haworthie");
  });

  it("US-SOZ-04 an approved species without a marker keeps the stored name", () => {
    expect(sharedSpecimenName({ name: "Zebra", marker: null }, "Zebra-Haworthie")).toBe("Zebra");
  });
});
