import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryLight } from "../../light/test-helpers";
import { TreatmentStub, MeasurementsStub } from "./cards-test-helpers";
import {
  NO_TREATMENTS,
  NO_MEASUREMENTS,
  NO_PROVENANCE,
  specimenCards,
  zoneDistribution,
  dueDate,
  type CardsDependencies,
} from "../index";
import { InMemoryCareProfiles } from "../care-profile/care-profile-test-helpers";
import { SpeciesStub, InMemorySpecimens, testSpecies } from "../shared/test-helpers";

const SPECIES = "11111111-1111-4111-8111-111111111111";
const INVISIBLE = "99999999-9999-4999-8999-999999999999";
const NEED_UNKNOWN = "44444444-4444-4444-8444-444444444444"; // no lux need, no default level (US-LIC-01)
const TODAY = "2026-10-03";
const light = new InMemoryLight();
let specimens: InMemorySpecimens;
let zone: string;
let shelf: string;
let box: string;
let foreignShelf: string;

const species = new SpeciesStub([
  { species: testSpecies(SPECIES) },
  {
    species: testSpecies(NEED_UNKNOWN, {
      latinName: "Ignotus need",
      germanName: null,
      lightDemandLux: null,
      standardLevel: null,
    }),
  },
]);
const dependencies = (extra: Partial<CardsDependencies> = {}): CardsDependencies => ({
  specimens,
  species,
  locations: light.locationAdapter(),
  zones: light.zoneAdapter(),
  measurements: NO_MEASUREMENTS,
  treatments: NO_TREATMENTS,
  ...extra,
});
const create = async (userId: string, name: string, extra: Record<string, unknown> = {}) => {
  const r = await specimens.create(userId, {
    speciesId: SPECIES,
    name,
    marker: null,
    locationId: null,
    caughtAt: "2026-09-01",
    ...extra,
  });
  if (typeof r === "string") throw new Error(r);
  return r;
};

beforeEach(async () => {
  light.zones.length = 0;
  light.locations.length = 0;
  const z = await light.zoneAdapter().create("anna", {
    name: "Zone 3",
    luxCeiling: 30000,
    ppfd: null,
    sortOrder: null,
    daylight: false,
  });
  zone = typeof z === "string" ? "" : z.id;
  const s = await light
    .locationAdapter()
    .create("anna", { name: "Regal Süd", lightZoneId: zone, kind: "indoor" });
  shelf = typeof s === "string" ? "" : s.id;
  const k = await light
    .locationAdapter()
    .create("anna", { name: "Kiste", lightZoneId: null, kind: "indoor" });
  box = typeof k === "string" ? "" : k.id;
  const f = await light
    .locationAdapter()
    .create("ben", { name: "Fensterbank", lightZoneId: null, kind: "indoor" });
  foreignShelf = typeof f === "string" ? "" : f.id;
  specimens = new InMemorySpecimens({ anna: [shelf, box], ben: [foreignShelf] });
});

describe("US-BES-06 due date of the open treatment", () => {
  it.each([
    ["2026-10-02", "überfällig seit 1 Tg.", "overdue", 1],
    ["2026-09-23", "überfällig seit 10 Tg.", "overdue", 10],
    ["2026-10-03", "heute fällig", "today", 0],
    ["2026-10-04", "in 1 Tg.", "soon", 1],
    ["2026-10-20", "in 17 Tg.", "soon", 17],
  ] as const)('%s yields "%s"', (due, text, kind, days) => {
    expect(dueDate(due, TODAY)).toEqual({ kind, days, text });
  });

  it("counts calendar days across month, year and leap-year boundaries", () => {
    expect(dueDate("2027-01-02", "2026-12-30").days).toBe(3);
    expect(dueDate("2028-03-01", "2028-02-28").days).toBe(2);
    expect(dueDate("2026-02-28", "2026-03-01")).toMatchObject({ kind: "overdue", days: 1 });
  });
});

describe("US-BES-06 Karte: Name, Art, Lichtzone, Status, Standort", () => {
  it("shows name, species, status, location and the light zone of the location", async () => {
    await create("anna", "Bogenhanf", { locationId: shelf });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({
      name: "Bogenhanf",
      speciesName: "Bogenhanf",
      status: "plant",
      location: "Regal Süd",
      lightZone: "Zone 3",
      lightZoneSource: "location",
      caughtAt: "2026-09-01",
    });
  });

  it("US-BES-03 carries species id and marker, so that the form can ask for missing markers", async () => {
    await create("anna", "Bogenhanf");
    await create("anna", "Bogenhanf – rot", { marker: "rot" });
    const cards = await specimenCards(dependencies(), "anna", TODAY);
    expect(cards.map((k) => [k.speciesId, k.marker])).toEqual([
      [SPECIES, null],
      [SPECIES, "rot"],
    ]);
  });

  it('a location without light zone and a missing location stay "unknown" (null), nothing is invented', async () => {
    await create("anna", "A", { locationId: box });
    await create("anna", "B");
    const cards = await specimenCards(dependencies(), "anna", TODAY);
    const target = (n: string) => cards.find((k) => k.name === n);
    expect(target("A")).toMatchObject({
      location: "Kiste",
      lightZone: null,
      lightZoneSource: null,
    });
    expect(target("B")).toMatchObject({ location: null, lightZone: null, lightZoneSource: null });
  });

  it('a species the account may not (no longer) see is called "unknown" (null)', async () => {
    await create("anna", "Geist", { speciesId: INVISIBLE });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card?.speciesName).toBeNull();
  });

  it("the German species name applies, otherwise the Latin one", async () => {
    const lat = "22222222-2222-4222-8222-222222222222";
    await create("anna", "Aloe", { speciesId: lat });
    const deps = dependencies({
      species: new SpeciesStub([
        { species: testSpecies(lat, { germanName: null, latinName: "Aloe vera" }) },
      ]),
    });
    expect((await specimenCards(deps, "anna", TODAY))[0]?.speciesName).toBe("Aloe vera");
  });

  it("US-VAR-07 marks only the card of a variegated cultivar, so only that plant offers event logging", async () => {
    const lat = "22222222-2222-4222-8222-222222222222";
    await create("anna", "Albo", { speciesId: lat });
    await create("anna", "Grün");
    await create("anna", "Geist", { speciesId: INVISIBLE });
    const deps = dependencies({
      species: new SpeciesStub([
        { species: testSpecies(SPECIES) },
        { species: testSpecies(lat, { cultivar: "Albo" }) },
      ]),
    });
    const cards = await specimenCards(deps, "anna", TODAY);
    expect(cards.map((c) => [c.name, c.variegated])).toEqual([
      ["Albo", true],
      ["Grün", undefined],
      ["Geist", undefined],
    ]);
  });

  it("US-BES-06 · SG-TYPE-08 carries the scientific and the German name of the species apart, so the view can set each (issue 2175)", async () => {
    const lat = "22222222-2222-4222-8222-222222222222";
    await create("anna", "Aloe", { speciesId: lat });
    await create("anna", "Geist", { speciesId: INVISIBLE });
    const deps = dependencies({
      species: new SpeciesStub([
        { species: testSpecies(lat, { germanName: "Echte Aloe", latinName: "Aloe vera" }) },
      ]),
    });
    const cards = await specimenCards(deps, "anna", TODAY);
    expect(cards[0]).toMatchObject({
      speciesLatinName: "Aloe vera",
      speciesGermanName: "Echte Aloe",
    });
    expect(cards[1]).toMatchObject({ speciesLatinName: null, speciesGermanName: null });
  });
});

describe("US-BES-04 card: a cutting stands under cutting light", () => {
  it("US-BES-04: a cutting shows the lowest zone as light zone, even without a zone at the location", async () => {
    await create("anna", "Steckling", { locationId: box, status: "cutting" });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({
      status: "cutting",
      location: "Kiste",
      lightZone: "Zone 3",
      lightZoneSource: "cutting",
    });
  });

  it("US-BES-04: a cutting at a location of a higher zone still shows the lowest zone", async () => {
    const high = await light.zoneAdapter().create("anna", {
      name: "Zone 4",
      luxCeiling: 50000,
      ppfd: null,
      sortOrder: null,
      daylight: false,
    });
    const zoneId = typeof high === "string" ? "" : high.id;
    const s = await light
      .locationAdapter()
      .create("anna", { name: "Oben", lightZoneId: zoneId, kind: "indoor" });
    const top = typeof s === "string" ? "" : s.id;
    specimens = new InMemorySpecimens({ anna: [top] });
    await create("anna", "Steckling", { locationId: top, status: "cutting" });
    await create("anna", "Pflanze", { locationId: top, status: "plant" });
    const cards = await specimenCards(dependencies(), "anna", TODAY);
    expect(cards.find((k) => k.name === "Steckling")?.lightZone).toBe("Zone 3");
    expect(cards.find((k) => k.name === "Pflanze")?.lightZone).toBe("Zone 4");
  });

  it("US-BES-04: without zones the light zone of a cutting stays unknown (P-08)", async () => {
    light.zones.length = 0;
    await create("anna", "Steckling", { status: "cutting" });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card?.lightZone).toBeNull();
  });
});

describe("US-BES-06 · #592 card: the same effective zone as the distribution", () => {
  // Zone 3 is the cutting light; Zone 4 is the only zone for adult plants.
  const adultZone = async () => {
    const z = await light.zoneAdapter().create("anna", {
      name: "Zone 4",
      luxCeiling: 50000,
      ppfd: null,
      sortOrder: null,
      daylight: false,
    });
    return typeof z === "string" ? "" : z.id;
  };

  it("US-BES-06 a location without zone falls back to the zone of the species, as in the distribution", async () => {
    await adultZone();
    await create("anna", "Bogenhanf", { locationId: box });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: "Zone 4", lightZoneSource: "species" });
    const distribution = await zoneDistribution(dependencies(), "anna");
    expect(distribution.zones.map((z) => [z.zone.name, z.count])).toEqual([["Zone 4", 1]]);
  });

  it("US-BES-09 my zone for the species applies on the card and says it comes from my care profile", async () => {
    const top = await adultZone();
    const profiles = new InMemoryCareProfiles({ anna: { zones: [zone, top] } });
    await profiles.update("anna", SPECIES, { lightZoneId: zone });
    await create("anna", "Bogenhanf");
    const [card] = await specimenCards(dependencies({ profiles }), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: "Zone 3", lightZoneSource: "profile" });
  });

  it("US-BES-06 the zone of the location wins over the zone of the species", async () => {
    await adultZone();
    await create("anna", "Bogenhanf", { locationId: shelf });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: "Zone 3", lightZoneSource: "location" });
  });

  it("US-BES-06 a species the account may not see gives no zone, nothing is invented (P-08)", async () => {
    await adultZone();
    await create("anna", "Geist", { speciesId: INVISIBLE, locationId: box });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: null, lightZoneSource: null });
  });
});

describe("US-BES-06 card: last measurement and photo", () => {
  it("without measurement: no measurement, no photo (placeholder), nothing invented", async () => {
    await create("anna", "Bogenhanf");
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lastMeasurement: null, photo: null });
  });

  it("shows the last measurement with quality, date and note and the photo of the most recent measurement with a photo", async () => {
    const e = await create("anna", "Bogenhanf");
    const measurements = new MeasurementsStub({
      [e.id]: {
        last: { date: "2026-10-01", value: 12.5, quality: "healthy", note: "Neues Blatt." },
        photo: { url: "/medien/alt.jpg", date: "2026-09-20" },
      },
    });
    const [card] = await specimenCards(dependencies({ measurements }), "anna", TODAY);
    expect(card?.lastMeasurement).toEqual({
      date: "2026-10-01",
      value: 12.5,
      quality: "healthy",
      note: "Neues Blatt.",
    });
    expect(card?.photo).toEqual({ url: "/medien/alt.jpg", date: "2026-09-20" });
  });

  it("etiolated/thin stays etiolated and is never reinterpreted as a success (etiolation is not a success)", async () => {
    const e = await create("anna", "Bogenhanf");
    const measurements = new MeasurementsStub({
      [e.id]: {
        last: { date: "2026-10-02", value: 9, quality: "etiolated", note: null },
        photo: null,
      },
    });
    const [card] = await specimenCards(dependencies({ measurements }), "anna", TODAY);
    expect(card?.lastMeasurement?.quality).toBe("etiolated");
  });

  it("asks the ports once for all own specimens, never for foreign ones (tenant, no N+1)", async () => {
    const a1 = await create("anna", "A1");
    const a2 = await create("anna", "A2");
    const b = await create("ben", "B1");
    const measurements = new MeasurementsStub({});
    const treatments = new TreatmentStub({});
    await specimenCards(dependencies({ measurements, treatments }), "anna", TODAY);
    for (const stub of [measurements, treatments]) {
      expect(stub.calls).toHaveLength(1);
      expect(stub.calls[0]?.userId).toBe("anna");
      expect([...(stub.calls[0]?.ids ?? [])].sort()).toEqual([a1.id, a2.id].sort());
      expect(stub.calls[0]?.ids).not.toContain(b.id);
    }
  });
});

describe("US-BES-06 Karte: offene Behandlung", () => {
  const treatment = (id: string, reason: string, dueAt: string) => ({ id, reason, dueAt });

  it("without open treatment: no treatment, 0 more", async () => {
    await create("anna", "Bogenhanf");
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ treatment: null, moreTreatments: 0 });
  });

  it("shows reason and due date of the one open treatment", async () => {
    const e = await create("anna", "Bogenhanf");
    const treatments = new TreatmentStub({
      [e.id]: [treatment("b1", "Wurzelfäule behandeln", "2026-09-30")],
    });
    const [card] = await specimenCards(dependencies({ treatments }), "anna", TODAY);
    expect(card?.treatment).toEqual({
      reason: "Wurzelfäule behandeln",
      dueDate: { kind: "overdue", days: 3, text: "überfällig seit 3 Tg." },
    });
    expect(card?.moreTreatments).toBe(0);
  });

  it('with several it shows the one due earliest and counts the others as "+N more"', async () => {
    const e = await create("anna", "Bogenhanf");
    const treatments = new TreatmentStub({
      [e.id]: [
        treatment("b1", "Umtopfen", "2026-10-10"),
        treatment("b2", "Neem spritzen", "2026-10-03"),
        treatment("b3", "Düngen", "2026-10-05"),
      ],
    });
    const [card] = await specimenCards(dependencies({ treatments }), "anna", TODAY);
    expect(card?.treatment).toMatchObject({
      reason: "Neem spritzen",
      dueDate: { text: "heute fällig" },
    });
    expect(card?.moreTreatments).toBe(2);
  });
});

describe("US-BES-06 tenant: only own specimens", () => {
  it("an account sees only cards of its specimens and no data of foreign locations", async () => {
    await create("anna", "Annas Pflanze", { locationId: shelf });
    await create("ben", "Bens Pflanze", { locationId: foreignShelf });
    const annas = await specimenCards(dependencies(), "anna", TODAY);
    const bens = await specimenCards(dependencies(), "ben", TODAY);
    expect(annas.map((k) => k.name)).toEqual(["Annas Pflanze"]);
    expect(bens.map((k) => k.name)).toEqual(["Bens Pflanze"]);
    expect(bens[0]?.location).toBe("Fensterbank");
    expect(JSON.stringify(bens)).not.toContain("Regal Süd");
    expect(await specimenCards(dependencies(), "carla", TODAY)).toEqual([]);
  });
});

describe("US-SOZ-13 card: where a specimen came from", () => {
  it("a specimen without provenance has none (nothing is invented, P-08)", async () => {
    const e = await create("anna", "Eigene");
    const [card] = await specimenCards(dependencies({ provenance: NO_PROVENANCE }), "anna", TODAY);
    expect(card?.id).toBe(e.id);
    expect(card?.provenance).toBeNull();
  });

  it("a received specimen shows from whom and when; the port is asked once, for the own active specimens only", async () => {
    const a = await create("anna", "Erhalten");
    const b = await create("anna", "Eigene 2");
    const gone = await create("anna", "Alt");
    await specimens.archive("anna", gone.id, "weg", "2026-10-01");
    const asked: (readonly string[])[] = [];
    const provenance = {
      forSpecimens: async (userId: string, ids: readonly string[]) => {
        asked.push(ids);
        return new Map([[a.id, { from: "Ben", date: "2026-10-10" }]]);
      },
    };
    const cards = await specimenCards(dependencies({ provenance }), "anna", TODAY);
    expect(cards.find((c) => c.id === a.id)?.provenance).toEqual({
      from: "Ben",
      date: "2026-10-10",
    });
    expect(cards.find((c) => c.id === b.id)?.provenance).toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toContain(gone.id);
  });

  it("a friend who has no display name is unknown (null), not made up", async () => {
    const a = await create("anna", "Erhalten");
    const provenance = {
      forSpecimens: async () => new Map([[a.id, { from: null, date: "2026-10-10" }]]),
    };
    const [card] = await specimenCards(dependencies({ provenance }), "anna", TODAY);
    expect(card?.provenance).toEqual({ from: null, date: "2026-10-10" });
  });

  it("without the port at all the cards work as before", async () => {
    await create("anna", "Eigene");
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card?.provenance).toBeNull();
  });
});

describe("US-LIC-01 card: the next step when the light need is unknown (P-08, P-09)", () => {
  it("US-LIC-01: Given a species without lux need and no zone of its own, when the card is read, then the zone is unknown and the next step is named", async () => {
    await create("anna", "Ohne Bedarf", { speciesId: NEED_UNKNOWN, locationId: box });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: null, lightNeedUnknown: true });
  });

  it("US-LIC-01: Given a location with a zone, when the card of a species without lux need is read, then no next step is named", async () => {
    await create("anna", "Am Regal", { speciesId: NEED_UNKNOWN, locationId: shelf });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: "Zone 3", lightNeedUnknown: false });
  });

  it("US-LIC-01: Given a species with a lux need and no zone, when the card is read, then no next step is named (the zone is unknown for another reason)", async () => {
    await create("anna", "Mit Bedarf", { locationId: box });
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).toMatchObject({ lightZone: null, lightNeedUnknown: false });
  });
});

describe("US-ACH-05 · DS-54 the card carries the growth figure, so the plant page needs no second read", () => {
  const FIGURE = { since: "2026-01-02", growth: 3 };
  const growthOf = (id: () => string, asked: string[][]): CardsDependencies["growth"] => ({
    forSpecimens: async (userId, ids) => {
      asked.push([userId, ...ids]);
      return new Map([[id(), FIGURE]]);
    },
  });

  it("US-ACH-05 · P-04 asks once for all own plants and puts the figure on the card that has one", async () => {
    const first = await create("anna", "Mit Zuwachs");
    const second = await create("anna", "Ohne Zuwachs", { marker: "b" });
    const asked: string[][] = [];
    const cards = await specimenCards(
      dependencies({ growth: growthOf(() => first.id, asked) }),
      "anna",
      TODAY,
    );
    expect(asked).toEqual([["anna", first.id, second.id]]);
    expect(cards.find((c) => c.id === first.id)?.growthFigure).toEqual(FIGURE);
    expect(cards.find((c) => c.id === second.id)).not.toHaveProperty("growthFigure");
  });

  it("US-ACH-05 · P-08 without the port no card has a figure", async () => {
    await create("anna", "Ohne Zuwachs");
    const [card] = await specimenCards(dependencies(), "anna", TODAY);
    expect(card).not.toHaveProperty("growthFigure");
  });
});
