import type { Species } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { proposalFieldsOf } from "./form";

const values = {
  latinName: "Echeveria elegans",
  germanName: "Elegante Echeverie",
  englishName: null,
  synonyms: ["Echeveria albicans", "Echeveria desmetiana"],
  difficulty: 2,
  standardLevel: 3,
  lightDemandLux: 40000,
  softLeaf: true,
  dormancyFrom: "11-01",
  dormancyUntil: null,
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  successCriteria: "Dichte Rosette.",
  source: null,
} as unknown as Species;

describe("US-BES-10 · Q-166 the rejected values fill the form that proposes the species again", () => {
  it("US-BES-10 · Q-166 numbers become the text of their field, synonyms one per line, soft leaf yes or no", () => {
    expect(proposalFieldsOf(values)).toMatchObject({
      latinName: "Echeveria elegans",
      germanName: "Elegante Echeverie",
      synonyms: "Echeveria albicans\nEcheveria desmetiana",
      difficulty: "2",
      standardLevel: "3",
      lightDemandLux: "40.000",
      softLeaf: "yes",
      dormancyFrom: "11-01",
      growthMeasure: "rosette_diameter",
    });
    expect(proposalFieldsOf({ ...values, softLeaf: false }).softLeaf).toBe("no");
  });

  it("US-BES-10 · Q-166 an unknown value is an empty field, never a made-up value (P-08)", () => {
    const fields = proposalFieldsOf({ ...values, softLeaf: null, difficulty: null } as Species);
    expect(fields).toMatchObject({
      englishName: "",
      dormancyUntil: "",
      source: "",
      softLeaf: "",
      difficulty: "",
    });
  });
});
