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

describe("US-VAR-03 the address of a merged cultivar entry leads to the remaining one (P-10)", () => {
  const GONE = "99999999-9999-4999-8999-999999999999";

  it("US-VAR-03 answers with the remaining entry and names the asked id", async () => {
    store.mergedEntry = async (_userId, asked) => (asked === GONE ? id : null);
    const found = await speciesLoadWithSources(store, { fieldSources }, "anna", GONE.toUpperCase());
    expect(found).toMatchObject({ id, mergedFrom: GONE, fieldSources: [STORY] });
  });

  it("US-VAR-03 an entry that was not merged carries no mergedFrom; an unknown id stays unknown", async () => {
    store.mergedEntry = async () => null;
    expect(await speciesLoadWithSources(store, { fieldSources }, "anna", id)).not.toHaveProperty(
      "mergedFrom",
    );
    expect(await speciesLoadWithSources(store, { fieldSources }, "anna", GONE)).toBeNull();
  });
});
