import { beforeEach, describe, expect, it, vi } from "vitest";
import { speciesLoadWithSources } from "../index";
import { InMemorySpecies } from "../test-helpers";
import type { FieldSource, SpeciesValues } from "../types";

// US-POK-09 (issue 1985): the species page prints one source line per source and credits the story (FR-BES-25).
const profile: SpeciesValues = {
  latinName: "Aloe vera",
  genus: "Aloe",
  epithet: "vera",
  cultivar: null,
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "x",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "y",
  botanicalStory: null,
  source: null,
};
const STORY: FieldSource = {
  field: "botanical_story",
  source: "wikipedia",
  link: "https://de.wikipedia.org/wiki/Echte_Aloe",
};

let store: InMemorySpecies;
let id: string;
const fieldSources = vi.fn(async () => [STORY]);

beforeEach(async () => {
  store = new InMemorySpecies();
  fieldSources.mockClear();
  const created = await store.create("anna", profile, [
    { field: "latin", display: "Aloe vera", norm: "aloe vera" },
  ]);
  id = created.value.id;
});

describe("US-POK-09 a species is read with the sources of its fields", () => {
  it("US-POK-09 adds the sources to a species the account may read", async () => {
    const found = await speciesLoadWithSources(store, { fieldSources }, "anna", id);
    expect(found?.latinName).toBe("Aloe vera");
    expect(found?.fieldSources).toEqual([STORY]);
    expect(fieldSources).toHaveBeenCalledWith("anna", id);
  });

  it("US-POK-09 reads no source of a species the account may not read (P-04)", async () => {
    expect(await speciesLoadWithSources(store, { fieldSources }, "ben", id)).toBeNull();
    expect(await speciesLoadWithSources(store, { fieldSources }, "anna", "no-id")).toBeNull();
    expect(fieldSources).not.toHaveBeenCalled();
  });
});
