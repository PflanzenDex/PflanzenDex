// US-BES-05: species compared by difficulty.
import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryLight } from "../../light/test-helpers";
import { difficultyOverview } from "./difficulty-overview";
import { InMemorySpecimens, SpeciesStub, testSpecies } from "../shared/test-helpers";
import { InMemoryCareProfiles } from "../care-profile/care-profile-test-helpers";

const SP_EASY = "11111111-1111-4111-8111-111111111111";
const SP_MEDIUM = "22222222-2222-4222-8222-222222222222";
const SP_HARD = "33333333-3333-4333-8333-333333333333";
const SP_HARD_A = "44444444-4444-4444-8444-444444444444";
const SP_HARD_GERMAN = "66666666-6666-4666-8666-666666666666"; // shown by its German name (US-QS-32)
const SP_FAMILY = "77777777-7777-4777-8777-777777777777"; // has a family (US-QS-32, SG-LIST-03)
const SP_FOREIGN = "99999999-9999-4999-8999-999999999999"; // visible only to ben
const SP_NO_NEED = "55555555-5555-4555-8555-555555555555"; // no lux need, no default level (US-LIC-01)

const species = new SpeciesStub([
  {
    species: testSpecies(SP_NO_NEED, {
      latinName: "Ignotus need",
      germanName: null,
      lightDemandLux: null,
      standardLevel: null,
    }),
  },
  {
    species: testSpecies(SP_EASY, {
      latinName: "Easy plant",
      germanName: "Leicht",
      difficulty: 1,
      lightDemandLux: 15_000,
      wateringHint: "alle 10 Tage",
      substrate: "Humus",
      pruning: "selten",
      successCriteria: "Neue Blätter.",
    }),
  },
  {
    species: testSpecies(SP_MEDIUM, {
      latinName: "Medium plant",
      germanName: null,
      difficulty: 2,
      lightDemandLux: 80_000,
      standardLevel: 3,
    }),
  },
  { species: testSpecies(SP_HARD, { latinName: "Zed hard", germanName: null, difficulty: 3 }) },
  { species: testSpecies(SP_HARD_A, { latinName: "Abe hard", germanName: null, difficulty: 3 }) },
  {
    species: testSpecies(SP_HARD_GERMAN, {
      latinName: "Zz hard",
      germanName: "Anker",
      difficulty: 3,
    }),
  },
  {
    species: testSpecies(SP_FAMILY, {
      latinName: "Ficus lyrata",
      germanName: "Geigenfeige",
      difficulty: 2,
      familyGerman: "Maulbeergewächse",
      familyLatin: "Moraceae",
    }),
  },
  { species: testSpecies(SP_FOREIGN, { latinName: "Bens", difficulty: 1 }), only: "ben" },
]);

const light = new InMemoryLight();
let specimens: InMemorySpecimens;
let n = 0;

const deps = () => ({ specimens, species, zones: light.zoneAdapter() });
const zones = async (userId: string, names: readonly string[]) => {
  const ceilings = [1_500, 15_000, 100_000, 110_000];
  for (const [i, name] of names.entries())
    await light.zoneAdapter().create(userId, {
      name,
      luxCeiling: ceilings[i] ?? 1,
      ppfd: null,
      sortOrder: null,
      daylight: false,
    });
};
const plant = async (userId: string, speciesId: string, status?: "archived") => {
  n += 1;
  const r = await specimens.create(userId, {
    speciesId,
    name: `Pflanze ${n}`,
    marker: null,
    locationId: null,
    caughtAt: null,
  });
  if (typeof r === "string") throw new Error(r);
  const i = specimens.rows.findIndex((z) => z.id === r.id);
  const row = specimens.rows[i];
  if (status && row) specimens.rows[i] = { ...row, status };
};
const rows = async (userId: string) => (await difficultyOverview(deps(), userId)).rows;

beforeEach(async () => {
  light.zones.length = 0;
  n = 0;
  specimens = new InMemorySpecimens();
  await zones("anna", ["Lampe 1", "Lampe 2", "Lampe 3", "Lampe 4"]);
});

describe("US-BES-05: difficulty overview", () => {
  it("has no rows without specimens", async () => {
    expect(await rows("anna")).toEqual([]);
  });

  it("lists one row per species, however many specimens it has", async () => {
    await plant("anna", SP_EASY);
    await plant("anna", SP_EASY);
    expect(await rows("anna")).toHaveLength(1);
  });

  it("sorts by difficulty ascending, ties by name, whatever the order of the specimens", async () => {
    await plant("anna", SP_HARD);
    await plant("anna", SP_MEDIUM);
    await plant("anna", SP_HARD_A);
    await plant("anna", SP_EASY);
    expect((await rows("anna")).map((r) => [r.difficulty, r.botanicalName])).toEqual([
      [1, "Easy plant"],
      [2, "Medium plant"],
      [3, "Abe hard"],
      [3, "Zed hard"],
    ]);
  });

  it("US-QS-32 ties are ordered by the name shown: the German name where the species has one (F-0119)", async () => {
    await plant("anna", SP_HARD_GERMAN);
    await plant("anna", SP_HARD);
    await plant("anna", SP_HARD_A);
    // Shown: Abe hard, Anker (the species Zz hard), Zed hard; by the Latin name Zz hard would come last.
    expect((await rows("anna")).map((r) => r.botanicalName)).toEqual([
      "Abe hard",
      "Zz hard",
      "Zed hard",
    ]);
  });

  it("carries the columns: species, botanical name, zone, watering, substrate, pruning, success", async () => {
    await plant("anna", SP_EASY);
    const [row] = await rows("anna");
    expect(row).toMatchObject({
      speciesId: SP_EASY,
      speciesName: "Leicht",
      botanicalName: "Easy plant",
      zone: { name: "Lampe 2" },
      wateringHint: "alle 10 Tage",
      substrate: "Humus",
      pruning: "selten",
      successCriteria: "Neue Blätter.",
      difficulty: 1,
    });
  });

  it("US-QS-32 carries the family of the species, German and Latin, for the meta line of the row (SG-LIST-03)", async () => {
    await plant("anna", SP_FAMILY);
    const [row] = await rows("anna");
    expect(row).toMatchObject({ familyGerman: "Maulbeergewächse", familyLatin: "Moraceae" });
  });

  it("US-QS-32 an unknown family stays null instead of a guess (P-08)", async () => {
    await plant("anna", SP_EASY);
    const [row] = await rows("anna");
    expect(row).toMatchObject({ familyGerman: null, familyLatin: null });
  });

  it("keeps unknown values as null instead of inventing them (P-08)", async () => {
    await plant("anna", SP_MEDIUM);
    const [row] = await rows("anna");
    expect(row).toMatchObject({ wateringHint: null, substrate: null, pruning: null });
  });

  it("shows the zone as unknown (null) when the account has no adult zone (P-08)", async () => {
    light.zones.length = 0;
    await zones("anna", ["Lampe 1"]);
    await plant("anna", SP_EASY);
    expect((await rows("anna"))[0]?.zone).toBeNull();
  });

  it("skips archived specimens, but an active one of the same species still counts", async () => {
    await plant("anna", SP_EASY, "archived");
    expect(await rows("anna")).toEqual([]);
    await plant("anna", SP_EASY);
    expect(await rows("anna")).toHaveLength(1);
  });

  it("skips a species that the account cannot read", async () => {
    await plant("anna", SP_FOREIGN);
    expect(await rows("anna")).toEqual([]);
  });

  it("US-BES-05 · P-10 counts the species it cannot read instead of dropping them silently", async () => {
    await plant("anna", SP_FOREIGN);
    await plant("anna", SP_FOREIGN);
    await plant("anna", SP_EASY);
    const overview = await difficultyOverview(deps(), "anna");
    expect(overview.rows).toHaveLength(1);
    expect(overview.unreadable).toBe(1);
  });
});

describe("US-BES-05 tenant: only own specimens and zones", () => {
  it("lists only the species of the asking account and uses only its zones", async () => {
    await zones("ben", ["Bens 1", "Bens 2"]);
    await plant("anna", SP_EASY);
    await plant("ben", SP_FOREIGN);
    await plant("ben", SP_HARD);
    expect((await rows("anna")).map((r) => [r.botanicalName, r.zone?.name])).toEqual([
      ["Easy plant", "Lampe 2"],
    ]);
    expect((await rows("ben")).map((r) => [r.botanicalName, r.zone?.name])).toEqual([
      ["Bens", "Bens 2"],
      ["Zed hard", "Bens 2"],
    ]);
  });
});

describe("US-BES-05 · US-BES-09 my care profile flows into the comparison (#306)", () => {
  const zoneIds = async () => (await light.zoneAdapter().list("anna")).map((z) => z.id);

  it("US-BES-09 my zone for a species replaces the derived zone and says it comes from my care profile", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2", "Lampe 3"]);
    await plant("anna", SP_EASY);
    const ids = await zoneIds();
    const profiles = new InMemoryCareProfiles({ anna: { zones: ids } });
    await profiles.update("anna", SP_EASY, { lightZoneId: ids[2] as string });
    const [row] = (await difficultyOverview({ ...deps(), profiles }, "anna")).rows;
    expect(row).toMatchObject({ zone: { name: "Lampe 3" }, zoneSource: "profile" });
  });

  it("US-BES-09 my watering intervals are carried next to the catalog hint", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2"]);
    await plant("anna", SP_EASY);
    const profiles = new InMemoryCareProfiles({ anna: { zones: await zoneIds() } });
    await profiles.update("anna", SP_EASY, { wateringGrowthDays: 7, wateringDormancyDays: 21 });
    const [row] = (await difficultyOverview({ ...deps(), profiles }, "anna")).rows;
    expect(row).toMatchObject({
      wateringHint: "alle 10 Tage",
      ownWatering: { growthDays: 7, dormancyDays: 21 },
    });
  });

  it("US-BES-05 without a care profile the catalog applies: derived zone, no own watering", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2"]);
    await plant("anna", SP_EASY);
    const [row] = await rows("anna");
    expect(row).toMatchObject({
      zone: { name: "Lampe 2" },
      zoneSource: "species",
      ownWatering: null,
    });
  });

  it("US-BES-05 · P-04 another account's profile does not change my comparison", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2"]);
    await plant("anna", SP_EASY);
    const profiles = new InMemoryCareProfiles({ ben: { zones: [] } });
    await profiles.update("ben", SP_EASY, { wateringGrowthDays: 3 });
    const [row] = (await difficultyOverview({ ...deps(), profiles }, "anna")).rows;
    expect(row).toMatchObject({ zoneSource: "species", ownWatering: null });
  });
});

describe("US-LIC-01 comparison: the next step when the light need is unknown (P-08, P-09)", () => {
  it("US-LIC-01: Given a species without lux need and no zone of my own, when the comparison is read, then the row names the next step", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2"]);
    await plant("anna", SP_NO_NEED);
    const [row] = await rows("anna");
    expect(row).toMatchObject({ zone: null, zoneSource: null, lightNeedUnknown: true });
  });

  it("US-LIC-01: Given my own zone for such a species, when the comparison is read, then the row names no next step", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2"]);
    await plant("anna", SP_NO_NEED);
    const ids = (await light.zoneAdapter().list("anna")).map((z) => z.id);
    const profiles = new InMemoryCareProfiles({ anna: { zones: ids } });
    await profiles.update("anna", SP_NO_NEED, { lightZoneId: ids[1] ?? null });
    const [row] = (await difficultyOverview({ ...deps(), profiles }, "anna")).rows;
    expect(row).toMatchObject({ zoneSource: "profile", lightNeedUnknown: false });
  });

  it("US-LIC-01: Given a species with a lux need, when the comparison is read, then its zone is named and no next step is", async () => {
    await zones("anna", ["Lampe 1", "Lampe 2"]);
    await plant("anna", SP_EASY);
    const [row] = await rows("anna");
    expect(row).toMatchObject({ zoneSource: "species", lightNeedUnknown: false });
  });
});
