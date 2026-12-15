import type { Species } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { FIELD_LABELS, FIELD_ROWS, rowValue } from "./proposal-fields";
import { EMPTY_PROPOSAL } from "./schemas";
import { FIELDS } from "./text";

const EMPTY = {
  latinName: "Aloe vera",
  genus: "Aloe",
  epithet: "vera",
  cultivar: null,
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: null,
  standardLevel: null,
  lightDemandLux: null,
  softLeaf: null,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: null,
  etiolationSigns: null,
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: null,
  botanicalStory: null,
  source: null,
  id: "s1",
  reviewStatus: "proposal",
  createdBy: "user",
  own: false,
  version: 1,
} as unknown as Species;

describe("US-BES-10 the proposal form and the review case read one field list (issue 2044)", () => {
  it("US-BES-10 every field of the proposal form is shown by the review case or is its title", () => {
    const shown = new Set(FIELD_ROWS.flatMap((row) => row.keys));
    const missing = Object.keys(EMPTY_PROPOSAL).filter(
      (key) => key !== "latinName" && !shown.has(key as keyof typeof EMPTY_PROPOSAL),
    );
    expect(missing).toEqual([]);
  });

  it("US-BES-10 every field of the form has a label, and the shared names of FIELDS are the same words (issue 2045, SG-COPY-03)", () => {
    expect(Object.keys(FIELD_LABELS).sort()).toEqual(Object.keys(EMPTY_PROPOSAL).sort());
    for (const key of Object.keys(FIELDS) as (keyof typeof FIELDS)[])
      if (key in FIELD_LABELS)
        expect(FIELD_LABELS[key as keyof typeof FIELD_LABELS]).toBe(FIELDS[key]);
    expect(FIELD_LABELS.etiolationSigns).toBe("Vergeilungsanzeichen");
  });

  it("US-BES-10 a proposal that fills every field gives a value for each row; an empty optional row is empty", () => {
    const full = {
      ...EMPTY,
      germanName: "Echte Aloe",
      englishName: "Aloe",
      familyGerman: "Affodillgewächse",
      familyLatin: "Asphodelaceae",
      difficulty: 1,
      standardLevel: 3,
      lightDemandLux: 30000,
      softLeaf: true,
      dormancyFrom: "11-15",
      dormancyUntil: "02-28",
      locationHint: "Fensterbank kühl",
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      wateringHint: "Selten gießen.",
      substrate: "Mineralisch",
      pruning: "Nicht nötig",
      growthHacks: "Mehr Licht",
      successCriteria: "Dichte Rosette.",
      synonyms: ["Aloe barbadensis", "Aloe vulgaris"],
      botanicalStory: "Seit der Antike bekannt.",
      source: "RHS",
    } as unknown as Species;
    for (const row of FIELD_ROWS) expect(rowValue(row, full), row.id).not.toBeNull();
    for (const row of FIELD_ROWS.filter((r) => !r.always))
      expect(rowValue(row, EMPTY), row.id).toBeNull();
  });

  it("US-BES-10 · P-08 the required rows say 'unbekannt' with their label when the value is unknown", () => {
    for (const id of ["lightDemandLux", "growthMeasure", "etiolationSigns", "successCriteria"]) {
      const row = FIELD_ROWS.find((r) => r.id === id);
      expect(row?.always, id).toBe(true);
      expect(row && rowValue(row, EMPTY), id).toBe("unbekannt");
    }
  });

  it("US-BES-10 the rows keep the sections of the page: names and short facts in Angaben, the texts in Beschreibung", () => {
    const section = (id: string) => FIELD_ROWS.find((r) => r.id === id)?.section;
    expect(
      ["germanName", "englishName", "familyGerman", "lightDemandLux", "source"].map(section),
    ).toEqual(Array(5).fill("facts"));
    expect(
      ["etiolationSigns", "wateringHint", "synonyms", "botanicalStory", "softLeaf"].map(section),
    ).toEqual(Array(5).fill("texts"));
  });
});
