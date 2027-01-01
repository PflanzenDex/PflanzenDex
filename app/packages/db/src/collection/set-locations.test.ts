import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, withAccount, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { createFixtureReviewedSpeciesAt } from "../fixtures.ts";
import { LocationPostgres, ZonePostgres } from "../light/index.ts";
import {
  SpecimenPostgres,
  specimenLocationRelease,
  specimenLocationUsers,
  specimenReattachLocations,
} from "./index.ts";
import type { SpecimenRow } from "./specimens.ts";

// US-PHA-03, US-BES-08, P-04: set the location of specimens (real PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cross-tenant cleanup/observation of FORCE-d tables: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
let specimens: SpecimenPostgres;
let locations: LocationPostgres;
let zones: ZonePostgres;
const anna = randomUUID();
const ben = randomUUID();
let species = "";

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  species = await createFixtureReviewedSpeciesAt();
  specimens = new SpecimenPostgres(pool);
  locations = new LocationPostgres(pool, [specimenLocationRelease]);
  zones = new ZonePostgres(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

const location = async (account: string, name: string) => {
  const s = await locations.create(account, { name, lightZoneId: null, kind: "indoor" });
  if (typeof s === "string") throw new Error(s);
  return s.id;
};
const specimen = async (account: string, name: string, locationId: string | null = null) => {
  const z = await specimens.create(account, {
    speciesId: species,
    name,
    marker: null,
    locationId,
    caughtAt: "2026-10-03",
  });
  if (typeof z === "string") throw new Error(z);
  return z;
};
const rows = (r: Awaited<ReturnType<SpecimenPostgres["setLocations"]>>) => r as SpecimenRow[];

describe("US-PHA-03 set locations in the database", () => {
  it("US-PHA-03 sets the location of several specimens in one call and returns the rows in order", async () => {
    const [a, b] = [await location(anna, "A1"), await location(anna, "A2")];
    const [x, y] = [await specimen(anna, "Eins"), await specimen(anna, "Zwei", a)];
    const r = rows(
      await specimens.setLocations(anna, [
        { specimenId: y.id, locationId: b },
        { specimenId: x.id, locationId: a },
      ]),
    );
    expect(r.map((z) => [z.id, z.locationId])).toEqual([
      [y.id, b],
      [x.id, a],
    ]);
    expect((await specimens.find(anna, x.id))?.locationId).toBe(a);
    expect((await specimens.find(anna, y.id))?.locationId).toBe(b);
  });

  it("US-PHA-03 setting the location it already has is a plain no-op (idempotent)", async () => {
    const a = await location(anna, "Gleich");
    const z = await specimen(anna, "Gleich", a);
    const r = rows(await specimens.setLocations(anna, [{ specimenId: z.id, locationId: a }]));
    expect(r).toEqual([z]);
  });

  it("US-PHA-03 an unknown specimen undoes the whole call", async () => {
    const a = await location(anna, "Rollback");
    const z = await specimen(anna, "Rollback");
    const r = await specimens.setLocations(anna, [
      { specimenId: z.id, locationId: a },
      { specimenId: randomUUID(), locationId: a },
    ]);
    expect(r).toBe("specimen_unknown");
    expect((await specimens.find(anna, z.id))?.locationId).toBeNull();
  });

  it("US-PHA-03 an archived specimen is refused and keeps its location", async () => {
    const [a, b] = [await location(anna, "Archiv1"), await location(anna, "Archiv2")];
    const z = await specimen(anna, "Archiviert", a);
    await specimens.archive(anna, z.id, "eingegangen", "2026-10-03");
    expect(await specimens.setLocations(anna, [{ specimenId: z.id, locationId: b }])).toBe(
      "archived",
    );
    expect((await specimens.find(anna, z.id))?.locationId).toBe(a);
  });

  it("US-PHA-03, P-04 a location of another account is refused by the composite foreign key", async () => {
    const foreign = await location(ben, "Bens Standort");
    const z = await specimen(anna, "Fremder Standort");
    expect(await specimens.setLocations(anna, [{ specimenId: z.id, locationId: foreign }])).toBe(
      "location_unknown",
    );
    expect((await specimens.find(anna, z.id))?.locationId).toBeNull();
  });

  it("US-PHA-03, P-04 another account neither sees nor changes the specimen", async () => {
    const [a, b] = [await location(anna, "Privat"), await location(ben, "Bens Privat")];
    const z = await specimen(anna, "Privat", a);
    expect(await specimens.setLocations(ben, [{ specimenId: z.id, locationId: b }])).toBe(
      "specimen_unknown",
    );
    expect((await specimens.find(anna, z.id))?.locationId).toBe(a);
  });
});

// US-LIC-02, US-BES-04, QG-D1, P-04: the own light zone of a specimen.
const zone = async (account: string, name: string) => {
  const z = await zones.create(account, {
    name,
    luxCeiling: 20_000,
    ppfd: null,
    sortOrder: null,
    daylight: false,
  });
  if (typeof z === "string") throw new Error(z);
  return z.id;
};
describe("US-LIC-02 own light zone of a specimen in the database", () => {
  it("US-LIC-02: a new specimen has no own zone; set, repeat and clear", async () => {
    const z = await specimen(anna, "Zone Eins");
    expect(z.lightZoneId ?? null).toBeNull();
    const a = await zone(anna, "Zone A");
    expect(await specimens.setLightZone(anna, z.id, a)).toMatchObject({ id: z.id, lightZoneId: a });
    expect(await specimens.setLightZone(anna, z.id, a)).toMatchObject({ lightZoneId: a });
    expect((await specimens.find(anna, z.id))?.lightZoneId).toBe(a);
    expect(await specimens.setLightZone(anna, z.id, null)).toMatchObject({ lightZoneId: null });
  });

  it("QG-D1, P-04: a zone of another account violates the same-account foreign key", async () => {
    const z = await specimen(anna, "Zone Fremd");
    const bens = await zone(ben, "Bens Zone");
    expect(await specimens.setLightZone(anna, z.id, bens)).toBe("zone_unknown");
    expect((await specimens.find(anna, z.id))?.lightZoneId ?? null).toBeNull();
  });

  it("QG-D1, P-04: a foreign specimen is invisible, so it looks unknown and stays unchanged", async () => {
    const z = await specimen(ben, "Bens Exemplar");
    const a = await zone(anna, "Zone B");
    expect(await specimens.setLightZone(anna, z.id, a)).toBe("not_found");
    expect((await specimens.find(ben, z.id))?.lightZoneId ?? null).toBeNull();
  });

  it("US-BES-07: an archived specimen stays unchanged", async () => {
    const z = await specimen(anna, "Zone Archiv");
    await specimens.archive(anna, z.id, "eingegangen", "2026-10-04");
    const a = await zone(anna, "Zone C");
    expect(await specimens.setLightZone(anna, z.id, a)).toBe("archived");
  });

  it("US-LIC-05, P-10: a zone a specimen carries is named as user and cannot be deleted unnoticed", async () => {
    const z = await specimen(anna, "Zone Nutzer");
    const a = await zone(anna, "Zone D");
    await specimens.setLightZone(anna, z.id, a);
    expect(await specimens.zoneUsers(anna, a)).toEqual([
      { kind: "specimen", id: z.id, name: "Zone Nutzer" },
    ]);
    expect(await specimens.zoneUsers(ben, a)).toEqual([]);
    expect(await zones.remove(anna, a)).toBe("in_use");
    await specimens.setLightZone(anna, z.id, null);
    expect(await zones.remove(anna, a)).toBe("deleted");
  });

  it("US-LIC-02: a specimen can be created with its own zone; a zone of another account is refused", async () => {
    const mine = await zone(anna, "Zone Neu");
    const bens = await zone(ben, "Bens Zone Neu");
    const base = { speciesId: species, marker: null, locationId: null, caughtAt: "2026-10-03" };
    const made = await specimens.create(anna, { ...base, name: "Zone Neu", lightZoneId: mine });
    expect(made).toMatchObject({ name: "Zone Neu", lightZoneId: mine });
    expect(
      await specimens.create(anna, { ...base, name: "Zone Fremd Neu", lightZoneId: bens }),
    ).toBe("zone_unknown");
  });
});

describe("US-ONB-02 removing a location a specimen stands at", () => {
  it("US-ONB-02 a location with a specimen is kept (foreign key), an empty one is removed", async () => {
    const used = await location(anna, "Belegt-ONB");
    await specimen(anna, "Steht dort", used);
    expect(await locations.remove(anna, used)).toBe("in_use");
    expect((await locations.list(anna)).some((l) => l.id === used)).toBe(true);
    const free = await location(anna, "Frei-ONB");
    expect(await locations.remove(anna, free)).toEqual({ released: [] });
  });

  it("US-LIC-05, P-04: locationUsers names the active plants of the account at one location, in name order", async () => {
    const bad = await location(anna, "Bad-LIC05");
    const flur = await location(anna, "Flur-LIC05");
    const efeu = await specimen(anna, "Efeu LIC05", bad);
    const farn = await specimen(anna, "Bogenhanf LIC05", bad);
    await specimen(anna, "Im Flur LIC05", flur);
    await specimen(ben, "Bens Pflanze LIC05");
    expect(await specimenLocationUsers(pool, anna, bad)).toEqual([
      { kind: "specimen", id: farn.id, name: "Bogenhanf LIC05" },
      { kind: "specimen", id: efeu.id, name: "Efeu LIC05" },
    ]);
    expect(await specimenLocationUsers(pool, ben, bad)).toEqual([]);
    expect(await specimenLocationUsers(pool, anna, randomUUID())).toEqual([]);
  });

  it("US-LIC-05: an archived plant is not counted, it cannot be moved (setLocations refuses it)", async () => {
    const attic = await location(anna, "Dach-LIC05");
    const gone = await specimen(anna, "Archiviert LIC05", attic);
    await specimens.archive(anna, gone.id, "eingegangen", "2026-10-04");
    expect(await specimenLocationUsers(pool, anna, attic)).toEqual([]);
  });
});

describe("US-LIC-05 archived plants do not block a location delete (owner decision 2026-12-13)", () => {
  const archived = async (account: string, name: string, locationId: string) => {
    const z = await specimen(account, name, locationId);
    await specimens.archive(account, z.id, "eingegangen", "2026-10-04");
    return z;
  };
  const reattach = (account: string, locationId: string, ids: readonly string[]) =>
    specimenReattachLocations(pool, account, locationId, ids);
  const locationOf = async (account: string, id: string) =>
    (await specimens.find(account, id)) as SpecimenRow;

  it("US-LIC-05 a location with only archived plants is deleted, the plants lose it and are named", async () => {
    const attic = await location(anna, "Dach-Archiv-LIC05");
    const a = await archived(anna, "Archiv Zwei LIC05", attic);
    const b = await archived(anna, "Archiv Eins LIC05", attic);
    expect(await locations.remove(anna, attic)).toEqual({
      released: [
        { kind: "specimen", id: b.id, name: "Archiv Eins LIC05" },
        { kind: "specimen", id: a.id, name: "Archiv Zwei LIC05" },
      ],
    });
    expect((await locations.list(anna)).some((l) => l.id === attic)).toBe(false);
    const kept = await locationOf(anna, a.id);
    expect(kept).toMatchObject({
      locationId: null,
      status: "archived",
      archivedReason: "eingegangen",
    });
  });

  it("US-LIC-05 an active plant still refuses; the archived plants keep their location (one transaction)", async () => {
    const hall = await location(anna, "Flur-Mix-LIC05");
    const gone = await archived(anna, "Archiv Mix LIC05", hall);
    await specimen(anna, "Aktiv Mix LIC05", hall);
    expect(await locations.remove(anna, hall)).toBe("in_use");
    expect((await locations.list(anna)).some((l) => l.id === hall)).toBe(true);
    expect((await locationOf(anna, gone.id)).locationId).toBe(hall);
  });

  it("US-LIC-05, P-04 an unknown or foreign location releases nobody", async () => {
    const hers = await location(anna, "Annas-Archiv-LIC05");
    const gone = await archived(anna, "Annas Archiv LIC05", hers);
    expect(await locations.remove(ben, hers)).toBe("not_found");
    expect(await locations.remove(anna, randomUUID())).toBe("not_found");
    expect((await locationOf(anna, gone.id)).locationId).toBe(hers);
  });

  it("US-LIC-05 the count of the refusal counts active plants only", async () => {
    const mixed = await location(anna, "Zaehler-LIC05");
    await archived(anna, "Archiv Zaehler LIC05", mixed);
    const active = await specimen(anna, "Aktiv Zaehler LIC05", mixed);
    expect(await specimenLocationUsers(pool, anna, mixed)).toEqual([
      { kind: "specimen", id: active.id, name: "Aktiv Zaehler LIC05" },
    ]);
  });

  it("US-LIC-05 reattach: gives the location back to the listed plants without one, whatever their status", async () => {
    const bath = await location(anna, "Bad-Zurueck-LIC05");
    const gone = await archived(anna, "Zurueck Archiv LIC05", bath);
    const other = await location(anna, "Anders-Zurueck-LIC05");
    const placed = await archived(anna, "Zurueck Platz LIC05", other);
    await locations.remove(anna, bath);
    const fresh = await location(anna, "Bad-Neu-LIC05");
    expect(await reattach(anna, fresh, [gone.id, placed.id])).toEqual([gone.id]);
    expect(await locationOf(anna, gone.id)).toMatchObject({
      locationId: fresh,
      status: "archived",
    });
    expect((await locationOf(anna, placed.id)).locationId).toBe(other);
  });

  it("US-LIC-05, P-04 reattach: a location of another account is refused, a foreign plant stays untouched", async () => {
    const mine = await location(anna, "Annas-Zurueck-LIC05");
    const bens = await location(ben, "Bens-Zurueck-LIC05");
    const gone = await archived(anna, "Annas Zurueck LIC05", mine);
    await locations.remove(anna, mine);
    expect(await reattach(anna, bens, [gone.id])).toBe("location_unknown");
    expect(await reattach(ben, bens, [gone.id])).toEqual([]);
    expect((await locationOf(anna, gone.id)).locationId).toBeNull();
  });
});

describe("US-QS-32 put plants back to their earlier locations in the database", () => {
  const placeOf = async (account: string, id: string) =>
    (await specimens.find(account, id))?.locationId;

  it("US-QS-32: each plant gets its earlier location back, or none, in one call", async () => {
    const [a, b] = [await location(anna, "Zurueck-A"), await location(anna, "Zurueck-B")];
    const [x, y] = [
      await specimen(anna, "Zurueck Eins", b),
      await specimen(anna, "Zurueck Zwei", b),
    ];
    const r = rows(
      await specimens.setLocations(anna, [
        { specimenId: x.id, locationId: a },
        { specimenId: y.id, locationId: null },
      ]),
    );
    expect(r.map((z) => [z.id, z.locationId])).toEqual([
      [x.id, a],
      [y.id, null],
    ]);
    expect([await placeOf(anna, x.id), await placeOf(anna, y.id)]).toEqual([a, null]);
  });

  it.each(["archived", "deleted location", "location of another account"])(
    "US-QS-32: one refused plant (%s) restores none",
    async (refusal) => {
      const [a, b] = [
        await location(anna, `Alt-${refusal}`),
        await location(anna, `Neu-${refusal}`),
      ];
      const first = await specimen(anna, `Erste ${refusal}`, b);
      const second = await specimen(anna, `Zweite ${refusal}`, b);
      let target = a;
      if (refusal === "archived")
        await specimens.archive(anna, second.id, "eingegangen", "2026-10-03");
      if (refusal === "deleted location") {
        target = await location(anna, "Kurz-da");
        await locations.remove(anna, target);
      }
      if (refusal === "location of another account") target = await location(ben, "Bens Ziel");
      const r = await specimens.setLocations(anna, [
        { specimenId: first.id, locationId: null },
        { specimenId: second.id, locationId: target },
      ]);
      expect(r).toBe(refusal === "archived" ? "archived" : "location_unknown");
      expect([await placeOf(anna, first.id), await placeOf(anna, second.id)]).toEqual([b, b]);
    },
  );

  it("US-QS-32, P-04: a plant of another account refuses the call, and neither account changes", async () => {
    const [mine, theirs] = [await location(anna, "Meins"), await location(ben, "Seins")];
    const z = await specimen(anna, "Meine Pflanze", mine);
    const bens = await specimen(ben, "Seine Pflanze", theirs);
    const r = await specimens.setLocations(anna, [
      { specimenId: z.id, locationId: null },
      { specimenId: bens.id, locationId: null },
    ]);
    expect(r).toBe("specimen_unknown");
    expect(await placeOf(anna, z.id)).toBe(mine);
    expect(await placeOf(ben, bens.id)).toBe(theirs);
  });
});
