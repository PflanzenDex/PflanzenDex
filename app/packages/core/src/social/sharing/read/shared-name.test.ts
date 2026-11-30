import { describe, expect, it } from "vitest";
import { sharedSpecimenName, UNKNOWN_SPECIES_NAME } from "../index";

// US-SOZ-04, FR-BES-11, owner decision d-198: the name of a specimen as it leaves the account.
describe("US-SOZ-04 FR-BES-11 the name of a shared specimen", () => {
  it("US-SOZ-04 FR-BES-11 the fixed text is 'unbekannte Art'", () => {
    expect(UNKNOWN_SPECIES_NAME).toBe("unbekannte Art");
  });

  it("US-SOZ-04 FR-BES-11 a species that is not approved gives the fixed text", () => {
    expect(sharedSpecimenName(null)).toBe(UNKNOWN_SPECIES_NAME);
  });

  it("US-SOZ-04 DM-BES-03 an approved species gives its own name, never a stored name or a marker", () => {
    expect(sharedSpecimenName("Zebra-Haworthie")).toBe("Zebra-Haworthie");
  });
});
