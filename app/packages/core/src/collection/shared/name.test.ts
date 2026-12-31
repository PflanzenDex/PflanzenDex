import { describe, expect, it } from "vitest";
import { speciesDisplayName, speciesFields, specimenName } from "./name";

describe("US-VAR-03 the plant keeps the former names of its entry", () => {
  const species = { germanName: null, latinName: "Monstera deliciosa 'Albo'" };

  it("US-VAR-03 passes them on after a merge, and names none without one", () => {
    expect(speciesFields({ ...species, formerNames: ["Monstera 'Alt'"] }).formerNames).toEqual([
      "Monstera 'Alt'",
    ]);
    expect(speciesFields({ ...species, formerNames: [] })).not.toHaveProperty("formerNames");
    expect(speciesFields(species)).not.toHaveProperty("formerNames");
    expect(speciesFields(null)).not.toHaveProperty("formerNames");
  });
});

describe("US-BES-02 naming rule (DM-BES-03)", () => {
  it('the specimen is named like the species, with a marker "Species – marker" (en dash with spaces)', () => {
    expect(specimenName("Bogenhanf", null)).toBe("Bogenhanf");
    expect(specimenName("Bogenhanf", "rot")).toBe("Bogenhanf – rot");
  });

  it("the species is named German, else Latin (never an invented name, P-08)", () => {
    expect(speciesDisplayName({ germanName: "Bogenhanf", latinName: "Dracaena trifasciata" })).toBe(
      "Bogenhanf",
    );
    expect(speciesDisplayName({ germanName: null, latinName: "Dracaena trifasciata" })).toBe(
      "Dracaena trifasciata",
    );
  });
});
