import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryLight } from "../../light/test-helpers";
import { zoneDistribution, type DistributionDependencies } from "../index";
import { SpeciesStub, InMemorySpecimens, testSpecies } from "../shared/test-helpers";

const SPECIES_LOW = "11111111-1111-4111-8111-111111111111"; // 15.000 Lux, Stufe 2: Lampe 2
const SPECIES_HIGH = "22222222-2222-4222-8222-222222222222"; // 40.000 Lux, Stufe 3: Lampe 3
const SPECIES_SOFT = "33333333-3333-4333-8333-333333333333"; // 100.000 Lux, soft leaf: stays in Lampe 2
const SPECIES_FOREIGN = "99999999-9999-4999-8999-999999999999"; // visible only to ben
const SPECIES_NEED_UNKNOWN = "44444444-4444-4444-8444-444444444444"; // no lux need, no default level (US-LIC-01)

const light = new InMemoryLight();
const species = new SpeciesStub([
  { species: testSpecies(SPECIES_LOW, { lightDemandLux: 15000, standardLevel: 2 }) },
  { species: testSpecies(SPECIES_HIGH, { lightDemandLux: 40000, standardLevel: 3 }) },
  { species: testSpecies(SPECIES_FOREIGN), only: "ben" },
  {
    species: testSpecies(SPECIES_SOFT, {
      lightDemandLux: 100_000,
      standardLevel: 2,
      softLeaf: true,
    }),
  },
  {
    species: testSpecies(SPECIES_NEED_UNKNOWN, {
      latinName: "Ignotus need",
      germanName: null,
      lightDemandLux: null,
      standardLevel: null,
    }),
  },
]);
let specimens: InMemorySpecimens;
let n = 0;
const zoneId: Record<string, string> = {};
const locationId: Record<string, string> = {};

const deps = (): DistributionDependencies => ({
  specimens,
  species,
  locations: light.locationAdapter(),
  zones: light.zoneAdapter(),
});

const zoneCreate = async (userId: string, names: readonly string[]) => {
  const luxCover = [1_500, 15_000, 100_000, 110_000];
  for (const [i, name] of names.entries()) {
    const z = await light.zoneAdapter().create(userId, {
      name,
      luxCeiling: luxCover[i] ?? 1,
      ppfd: null,
      sortOrder: null,
      daylight: false,
    });
    if (typeof z === "string") throw new Error(z);
    zoneId[`${userId}:${name}`] = z.id;
  }
};
const location = async (userId: string, name: string, zone: string | null) => {
  const s = await light.locationAdapter().create(userId, {
    name,
    lightZoneId: zone === null ? null : (zoneId[`${userId}:${zone}`] ?? null),
    kind: "indoor",
  });
  if (typeof s === "string") throw new Error(s);
  locationId[`${userId}:${name}`] = s.id;
};
type Status = "plant" | "cutting" | "archived";
const create = async (
  userId: string,
  place: string | null,
  extra: { speciesId?: string; status?: Status } = {},
) => {
  n += 1;
  const r = await specimens.create(userId, {
    speciesId: extra.speciesId ?? SPECIES_LOW,
    name: `Pflanze ${n}`,
    marker: null,
    locationId: place === null ? null : (locationId[`${userId}:${place}`] ?? null),
    caughtAt: null,
  });
  if (typeof r === "string") throw new Error(r);
  const i = specimens.rows.findIndex((z) => z.id === r.id);
  const row = specimens.rows[i];
  if (extra.status && row) specimens.rows[i] = { ...row, status: extra.status };
};
const counts = async (userId: string) =>
  (await zoneDistribution(deps(), userId)).zones.map((z) => [z.zone.name, z.count]);

beforeEach(async () => {
  light.zones.length = 0;
  light.locations.length = 0;
  n = 0;
  await zoneCreate("anna", ["Lampe 1", "Lampe 2", "Lampe 3", "Lampe 4"]);
  await location("anna", "Steckling-Ecke", "Lampe 1");
  await location("anna", "Fensterbank", "Lampe 2");
  await location("anna", "Regal", "Lampe 3");
  await location("anna", "Wüstenbank", "Lampe 4");
  await location("anna", "Kiste", null);
  specimens = new InMemorySpecimens({
    anna: Object.entries(locationId)
      .filter(([k]) => k.startsWith("anna:"))
      .map(([, id]) => id),
    ben: [],
  });
});

describe("US-LIC-02 count per zone 2 to 4 at specimen level", () => {
  it("counts the specimens per zone 2 to 4 in the order of the zones, also zones with zero", async () => {
    await create("anna", "Fensterbank");
    await create("anna", "Regal");
    await create("anna", "Regal");
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 1],
      ["Lampe 3", 2],
      ["Lampe 4", 0],
    ]);
  });

  it("the zone of the specimen (via its location) takes precedence over the zone of the species", async () => {
    // The species belongs to lamp 2, but the specimen stands under lamp 4.
    await create("anna", "Wüstenbank", { speciesId: SPECIES_LOW });
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 0],
      ["Lampe 3", 0],
      ["Lampe 4", 1],
    ]);
  });

  it("without a zone on the specimen the zone of the species derived from the lux need applies", async () => {
    await create("anna", null, { speciesId: SPECIES_LOW });
    await create("anna", "Kiste", { speciesId: SPECIES_HIGH }); // Standort ohne Zone
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 1],
      ["Lampe 3", 1],
      ["Lampe 4", 0],
    ]);
  });

  it("US-LIC-01: Given a species marked soft-leaved C3, when its zone is derived, then it is not promoted by its lux need", async () => {
    await create("anna", "Kiste", { speciesId: SPECIES_SOFT });
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 1],
      ["Lampe 3", 0],
      ["Lampe 4", 0],
    ]);
  });

  it("cutting light does not count: status cutting and location in the lowest zone", async () => {
    await create("anna", "Fensterbank", { status: "cutting" });
    await create("anna", "Steckling-Ecke");
    const v = await zoneDistribution(deps(), "anna");
    expect(v.zones.map((z) => z.count)).toEqual([0, 0, 0]);
    expect(v.notCounted.cuttingLight).toBe(2);
  });

  it("archived specimens do not count and are reported (nothing disappears silently)", async () => {
    await create("anna", "Regal", { status: "archived" });
    const v = await zoneDistribution(deps(), "anna");
    expect(v.zones.map((z) => z.count)).toEqual([0, 0, 0]);
    expect(v.notCounted.archived).toBe(1);
  });

  it('a specimen whose species is not readable and that has no zone is called "zone unknown" (P-08)', async () => {
    await create("anna", null, { speciesId: SPECIES_FOREIGN });
    const v = await zoneDistribution(deps(), "anna");
    expect(v.zones.map((z) => z.count)).toEqual([0, 0, 0]);
    expect(v.notCounted.zoneUnknown).toBe(1);
  });
});

describe("US-LIC-02 thinnest zone and tie", () => {
  it("names the thinnest zone and says what to do next (P-09)", async () => {
    await create("anna", "Fensterbank");
    await create("anna", "Fensterbank");
    await create("anna", "Regal");
    await create("anna", "Regal");
    await create("anna", "Wüstenbank");
    const v = await zoneDistribution(deps(), "anna");
    expect(v.thinnest.map((z) => z.name)).toEqual(["Lampe 4"]);
    expect(v.hint.text).toContain("Zone 4");
    expect(v.hint.nextAction).not.toBe("");
  });

  it("US-LIC-02 the thinnest zone reads plainly and its next step points to the wishlist (P-09, issue 897)", async () => {
    await create("anna", "Fensterbank");
    await create("anna", "Fensterbank");
    await create("anna", "Regal");
    await create("anna", "Regal");
    await create("anna", "Wüstenbank");
    const v = await zoneDistribution(deps(), "anna");
    expect(v.hint.text).toContain("am leersten");
    expect(v.hint.text).not.toContain("dünnste");
    expect(v.hint.nextAction).toContain("Wunschliste");
    expect(v.hint.nextAction).not.toContain("Plane");
  });

  it("with a tie it names all tied ones and points to the wishlist", async () => {
    await create("anna", "Fensterbank");
    await create("anna", "Fensterbank");
    await create("anna", "Regal");
    await create("anna", "Wüstenbank");
    const v = await zoneDistribution(deps(), "anna");
    expect(v.thinnest.map((z) => z.name)).toEqual(["Lampe 3", "Lampe 4"]);
    expect(v.hint.text).toContain("Zone 3 und Zone 4");
    expect(v.hint.nextAction).toContain("Wunschliste");
    expect(v.hint.nextAction).toContain("eigene Lichtzone"); // US-LIC-02, P-09: names the second way as well
  });

  it("with a tie of all three zones all three are in the list", async () => {
    await create("anna", "Fensterbank");
    await create("anna", "Regal");
    await create("anna", "Wüstenbank");
    const v = await zoneDistribution(deps(), "anna");
    expect(v.thinnest.map((z) => z.name)).toEqual(["Lampe 2", "Lampe 3", "Lampe 4"]);
    expect(v.hint.text).toContain("Zone 2, Zone 3 und Zone 4");
    expect(v.hint.nextAction).toContain("Wunschliste");
  });

  it("without counted specimens there is no thinnest zone, but a hint to the next specimen", async () => {
    const v = await zoneDistribution(deps(), "anna");
    expect(v.thinnest).toEqual([]);
    expect(v.hint.text).toContain("Noch keine Pflanze");
    expect(v.hint.nextAction).toContain("Pflanze");
  });

  it("without zones for adults (fewer than two light zones) the hint says to create zones", async () => {
    await zoneCreate("carla", ["Einzige Lampe"]);
    const v = await zoneDistribution(deps(), "carla");
    expect(v.zones).toEqual([]);
    expect(v.thinnest).toEqual([]);
    expect(v.hint.nextAction).toContain("Lichtzone");
  });

  it("US-LIC-02 · issue 1917 the hint for fewer than two zones names only the creation of zones", async () => {
    await zoneCreate("dora", ["Einzige Lampe"]);
    const v = await zoneDistribution(deps(), "dora");
    expect(v.hint.nextAction).toBe("Lege unter „Licht“ mindestens zwei Lichtzonen an.");
  });
});

describe("US-LIC-02 tenant: only own specimens and zones", () => {
  it("counts only the specimens of the asking account and knows no foreign zones", async () => {
    await zoneCreate("ben", ["Bens 1", "Bens 2", "Bens 3"]);
    await location("ben", "Bens Regal", "Bens 3");
    specimens = new InMemorySpecimens({
      anna: [locationId["anna:Regal"] as string],
      ben: [locationId["ben:Bens Regal"] as string],
    });
    await create("anna", "Regal");
    await create("ben", "Bens Regal");
    await create("ben", "Bens Regal");
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 0],
      ["Lampe 3", 1],
      ["Lampe 4", 0],
    ]);
    expect(await counts("ben")).toEqual([
      ["Bens 2", 0],
      ["Bens 3", 2],
    ]);
  });
});

/** Sets the own light zone of the last specimen created (US-LIC-02), as the operation would. */
const own = (zoneName: string, userId = "anna") => {
  const i = specimens.rows.length - 1;
  const row = specimens.rows[i];
  if (row) specimens.rows[i] = { ...row, lightZoneId: zoneId[`${userId}:${zoneName}`] ?? null };
};

describe("US-LIC-02 / US-BES-04 own light zone of the specimen", () => {
  it("US-LIC-02: Given a specimen with its own zone, when the distribution is counted, then the own zone beats location and species", async () => {
    await create("anna", "Fensterbank", { speciesId: SPECIES_LOW }); // location and species say lamp 2
    own("Lampe 4");
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 0],
      ["Lampe 3", 0],
      ["Lampe 4", 1],
    ]);
  });

  it("US-LIC-02: Given a specimen without a location and with its own zone, when counted, then it counts there instead of the species zone", async () => {
    await create("anna", null, { speciesId: SPECIES_LOW });
    own("Lampe 3");
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 0],
      ["Lampe 3", 1],
      ["Lampe 4", 0],
    ]);
  });

  it("US-BES-04: a cutting stays under cutting light even with an own zone, an archived specimen does not count", async () => {
    await create("anna", null, { status: "cutting" });
    own("Lampe 4");
    await create("anna", null, { status: "archived" });
    own("Lampe 4");
    const v = await zoneDistribution(deps(), "anna");
    expect(v.zones.map((z) => z.count)).toEqual([0, 0, 0]);
    expect(v.notCounted).toMatchObject({ cuttingLight: 1, archived: 1 });
  });

  it("US-LIC-02 (P-04): a zone of another account on the row is not found among the own zones and does not count", async () => {
    await zoneCreate("ben", ["Bens 1", "Bens 2"]);
    await create("anna", null, { speciesId: SPECIES_LOW });
    own("Bens 2", "ben");
    expect(await counts("anna")).toEqual([
      ["Lampe 2", 1], // falls back to the species zone
      ["Lampe 3", 0],
      ["Lampe 4", 0],
    ]);
  });
});

describe("US-LIC-01 the species whose light need is unknown are named with their next step (P-08, P-09)", () => {
  it("US-LIC-01: Given specimens whose species has no lux need, when the distribution is read, then they are not counted and the species is named", async () => {
    await create("anna", null, { speciesId: SPECIES_NEED_UNKNOWN });
    await create("anna", null, { speciesId: SPECIES_NEED_UNKNOWN });
    const v = await zoneDistribution(deps(), "anna");
    expect(v.notCounted.zoneUnknown).toBe(2);
    expect(v.lightNeedUnknown).toEqual([
      { speciesId: SPECIES_NEED_UNKNOWN, speciesName: "Ignotus need" },
    ]);
  });

  it("US-LIC-01: Given a specimen with a location zone although its species has no lux need, when the distribution is read, then nothing is named", async () => {
    await create("anna", "Fensterbank", { speciesId: SPECIES_NEED_UNKNOWN });
    const v = await zoneDistribution(deps(), "anna");
    expect(v.lightNeedUnknown).toEqual([]);
    expect(v.notCounted.zoneUnknown).toBe(0);
  });
});

/** The plant rows the light-zones sheet opens (US-QS-32, issue 1917): the same classification as the count, per plant. */
describe("US-LIC-02 · issue 1917 the plants behind every count (nothing disappears silently, P-10)", () => {
  const names = (plants: readonly { name: string }[]) => plants.map((p) => p.name);

  it("lists the plants of every zone 2 to 4 by name, and the count is the length of the list", async () => {
    await create("anna", "Regal"); // Pflanze 1
    await create("anna", "Fensterbank"); // Pflanze 2
    await create("anna", "Regal"); // Pflanze 3
    const v = await zoneDistribution(deps(), "anna");
    expect(v.zones.map((z) => [z.zone.name, names(z.plants)])).toEqual([
      ["Lampe 2", ["Pflanze 2"]],
      ["Lampe 3", ["Pflanze 1", "Pflanze 3"]],
      ["Lampe 4", []],
    ]);
    for (const z of v.zones) expect(z.plants).toHaveLength(z.count);
  });

  it("names the location of the plant, or null where it has none (P-08)", async () => {
    await create("anna", "Regal");
    await create("anna", null, { speciesId: SPECIES_LOW });
    const v = await zoneDistribution(deps(), "anna");
    const plants = v.zones.flatMap((z) => z.plants);
    expect(plants.map((p) => [p.name, p.location])).toEqual([
      ["Pflanze 2", null],
      ["Pflanze 1", "Regal"],
    ]);
    expect(plants.map((p) => p.speciesId)).toEqual([SPECIES_LOW, SPECIES_LOW]);
  });

  it("sorts the plants of a zone by name in the German order", async () => {
    await create("anna", "Regal");
    await create("anna", "Regal");
    await create("anna", "Regal");
    for (const [i, name] of ["Zitrone", "Ähre", "Zwiebel"].entries()) {
      const row = specimens.rows[i];
      if (row) specimens.rows[i] = { ...row, name };
    }
    const v = await zoneDistribution(deps(), "anna");
    expect(names(v.zones[1]?.plants ?? [])).toEqual(["Ähre", "Zitrone", "Zwiebel"]);
  });

  it("the lowest zone is the cutting light row with its plants, and it is no zone of the comparison", async () => {
    await create("anna", "Fensterbank", { status: "cutting" }); // Pflanze 1
    await create("anna", "Steckling-Ecke"); // Pflanze 2
    const v = await zoneDistribution(deps(), "anna");
    expect(v.cuttingLight?.zone.name).toBe("Lampe 1");
    expect(names(v.cuttingLight?.plants ?? [])).toEqual(["Pflanze 1", "Pflanze 2"]);
    expect(v.cuttingLight?.count).toBe(2);
    expect(v.zones.map((z) => z.zone.name)).toEqual(["Lampe 2", "Lampe 3", "Lampe 4"]);
    expect(v.thinnest).toEqual([]);
  });

  it("without zones there is no cutting light row (P-08)", async () => {
    light.zones.length = 0;
    const v = await zoneDistribution(deps(), "anna");
    expect(v.cuttingLight).toBeNull();
  });

  it("US-LIC-05 · FX-41.7 lists a plant once: the plants of the cutting light stand behind their own row, only the plants of an unknown zone are uncounted", async () => {
    await create("anna", "Regal"); // counted, not in the uncounted list
    await create("anna", "Steckling-Ecke"); // Pflanze 2: cutting light
    await create("anna", null, { speciesId: SPECIES_NEED_UNKNOWN }); // Pflanze 3: zone unknown
    await create("anna", "Regal", { status: "archived" }); // archived: no mention
    const v = await zoneDistribution(deps(), "anna");
    expect(v.uncounted.map((p) => [p.name, p.reason])).toEqual([["Pflanze 3", "zoneUnknown"]]);
    expect(names(v.cuttingLight?.plants ?? [])).toEqual(["Pflanze 2"]);
    expect(v.uncounted).toHaveLength(v.notCounted.zoneUnknown);
    // The counts of the AI read keep the cutting light: it is not counted among zones 2 to 4, and it is still named (P-10).
    expect(v.notCounted.cuttingLight).toBe(1);
  });

  it("US-LIC-05 · FX-41.7 an account without zones has no cutting light row, so a cutting is named among the uncounted ones (P-10)", async () => {
    await create("anna", null, { status: "cutting" }); // Pflanze 1
    light.zones.length = 0;
    const v = await zoneDistribution(deps(), "anna");
    expect(v.cuttingLight).toBeNull();
    expect(v.uncounted.map((p) => [p.name, p.reason])).toEqual([["Pflanze 1", "cuttingLight"]]);
  });

  it("US-LIC-05 · FX-41.7 every active plant stands behind exactly one count: a zone, the cutting light or the uncounted ones", async () => {
    await create("anna", "Regal"); // zone
    await create("anna", "Fensterbank", { status: "cutting" }); // cutting status
    await create("anna", "Steckling-Ecke"); // location in the cutting light
    await create("anna", null, { speciesId: SPECIES_NEED_UNKNOWN }); // zone unknown
    await create("anna", "Regal", { status: "archived" }); // archived: behind no list
    const v = await zoneDistribution(deps(), "anna");
    const listed = [
      ...v.zones.flatMap((z) => z.plants),
      ...(v.cuttingLight?.plants ?? []),
      ...v.uncounted,
    ].map((p) => p.id);
    expect(listed).toHaveLength(4);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("names the species of a plant whose zone is unknown, so that its light need can be entered (US-LIC-01)", async () => {
    await create("anna", null, { speciesId: SPECIES_NEED_UNKNOWN });
    const v = await zoneDistribution(deps(), "anna");
    expect(v.uncounted.map((p) => p.speciesId)).toEqual([SPECIES_NEED_UNKNOWN]);
    expect(v.lightNeedUnknown.map((g) => g.speciesId)).toEqual([SPECIES_NEED_UNKNOWN]);
  });

  it("a plant with an own zone is listed in that zone, a cutting stays in the cutting light list (US-BES-04)", async () => {
    await create("anna", "Fensterbank"); // Pflanze 1 → own Lampe 4
    own("Lampe 4");
    await create("anna", null, { status: "cutting" }); // Pflanze 2 → cutting light despite its own zone
    own("Lampe 4");
    const v = await zoneDistribution(deps(), "anna");
    expect(names(v.zones[2]?.plants ?? [])).toEqual(["Pflanze 1"]);
    expect(names(v.cuttingLight?.plants ?? [])).toEqual(["Pflanze 2"]);
  });

  it("US-LIC-02 (P-04): lists only the plants of the asking account", async () => {
    await zoneCreate("ben", ["Bens 1", "Bens 2", "Bens 3"]);
    await location("ben", "Bens Regal", "Bens 3");
    specimens = new InMemorySpecimens({
      anna: [locationId["anna:Regal"] as string],
      ben: [locationId["ben:Bens Regal"] as string],
    });
    await create("anna", "Regal");
    await create("ben", "Bens Regal");
    const a = await zoneDistribution(deps(), "anna");
    const b = await zoneDistribution(deps(), "ben");
    expect(a.zones.flatMap((z) => z.plants.map((p) => p.id))).toHaveLength(1);
    expect(b.zones.flatMap((z) => z.plants.map((p) => p.id))).toHaveLength(1);
    expect(a.zones.flatMap((z) => z.plants.map((p) => p.id))).not.toEqual(
      b.zones.flatMap((z) => z.plants.map((p) => p.id)),
    );
  });
});
