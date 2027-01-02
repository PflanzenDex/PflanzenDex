import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { SpecimenPostgres } from "../collection/index.ts";
import { ZonePostgres } from "../light/index.ts";
import { EquipmentPostgres, LampMeasurementsPostgres, PotPlacementPostgres } from "./index.ts";

// US-QS-32, US-EQU-01, P-04, P-10: change and delete a record per account (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
let equipment: EquipmentPostgres;
let measurements: LampMeasurementsPostgres;
let placements: PotPlacementPostgres;
let specimens: SpecimenPostgres;
let zones: ZonePostgres;
const anna = randomUUID();
const ben = randomUUID();
let species = "";
type Bare = Parameters<EquipmentPostgres["create"]>[1];
const bare: Bare = {
  type: "Timer",
  name: "Uhr",
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  lightZoneId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  equipment = new EquipmentPostgres(pool);
  measurements = new LampMeasurementsPostgres(pool);
  placements = new PotPlacementPostgres(pool);
  specimens = new SpecimenPostgres(pool);
  zones = new ZonePostgres(pool);
  const { createFixtureReviewedSpeciesAt } = await import("../fixtures.ts");
  species = await createFixtureReviewedSpeciesAt();
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

const made = async (user: string, values: Partial<Bare> & { name: string }) => {
  const type = values.type ?? "Timer";
  const row = await equipment.create(
    user,
    { ...bare, ...values },
    type === "Fertilizer" ? null : "active",
  );
  if (typeof row === "string") throw new Error(row);
  return row;
};
const zoneOf = async (user: string, name: string) => {
  const z = await zones.create(user, {
    name,
    luxCeiling: 15000,
    ppfd: null,
    sortOrder: null,
    daylight: false,
  });
  if (typeof z === "string") throw new Error(z);
  return z.id;
};
const plant = async (user: string, name: string) => {
  const r = await specimens.create(user, {
    speciesId: species,
    name,
    marker: null,
    locationId: null,
    caughtAt: "2026-09-01",
    status: "plant",
  });
  if (typeof r === "string") throw new Error(r);
  return r.id;
};

describe("US-QS-32 update a record in the database", () => {
  it("US-QS-32 changes the fields, keeps the state without a new one and sets a new one", async () => {
    const row = await made(anna, { name: "Uhr-1", manufacturer: "Acme", priceEur: 5 });
    const same = await equipment.update(anna, row.id, {
      ...bare,
      name: "Uhr-1b",
      note: "Flur",
      status: null,
    });
    expect(same).toMatchObject({
      name: "Uhr-1b",
      manufacturer: null,
      priceEur: null,
      note: "Flur",
      status: "active",
    });
    expect(
      await equipment.update(anna, row.id, { ...bare, name: "Uhr-1b", status: "defective" }),
    ).toMatchObject({
      status: "defective",
    });
  });

  it("US-QS-32 a pot keeps its size fields and a lamp its light zone and data", async () => {
    const pot = await made(anna, { type: "Pot", name: "Topf-U" });
    expect(
      await equipment.update(anna, pot.id, {
        ...bare,
        type: "Pot",
        name: "Topf-U",
        diameterCm: 14.5,
        material: "Ton",
        drainage: false,
        status: null,
      }),
    ).toMatchObject({ diameterCm: 14.5, material: "Ton", drainage: false });
    const z1 = await zoneOf(anna, "Z-U-1");
    const z2 = await zoneOf(anna, "Z-U-2");
    const lamp = await made(anna, { type: "Lamp", name: "Lampe-U", lightZoneId: z1 });
    await equipment.setLampData(anna, lamp.id, { powerW: 100, luxStatement: 9000 });
    expect(
      await equipment.update(anna, lamp.id, {
        ...bare,
        type: "Lamp",
        name: "Lampe-U",
        lightZoneId: z2,
        status: "retired",
      }),
    ).toMatchObject({ lightZoneId: z2, status: "retired", powerW: 100, luxStatement: 9000 });
  });

  it("US-QS-32 a consumable keeps no state", async () => {
    const soil = await made(anna, { type: "Fertilizer", name: "Dünger-U" });
    expect(
      await equipment.update(anna, soil.id, {
        ...bare,
        type: "Fertilizer",
        name: "Dünger-U2",
        status: null,
      }),
    ).toMatchObject({ name: "Dünger-U2", status: null, supply: "available" });
  });

  it("US-QS-32 the type is locked, another name of the account is taken, an unknown record is not found", async () => {
    const a = await made(anna, { name: "Uhr-T" });
    await made(anna, { name: "Uhr-T2" });
    expect(
      await equipment.update(anna, a.id, { ...bare, type: "Pump", name: "Uhr-T", status: null }),
    ).toBe("type_locked");
    expect(await equipment.update(anna, a.id, { ...bare, name: "UHR-T2", status: null })).toBe(
      "name_taken",
    );
    expect(
      await equipment.update(anna, a.id, { ...bare, name: "UHR-T", status: null }),
    ).toMatchObject({ name: "UHR-T" });
    expect(
      await equipment.update(anna, randomUUID(), { ...bare, name: "Nichts", status: null }),
    ).toBe("not_found");
  });

  it("P-04 another account cannot change a record and its zone looks unknown", async () => {
    const mine = await made(anna, { name: "Uhr-P" });
    expect(await equipment.update(ben, mine.id, { ...bare, name: "Fremd", status: null })).toBe(
      "not_found",
    );
    const foreignZone = await zoneOf(ben, "Z-U-Fremd");
    const lamp = await made(anna, {
      type: "Lamp",
      name: "Lampe-P",
      lightZoneId: await zoneOf(anna, "Z-U-3"),
    });
    expect(
      await equipment.update(anna, lamp.id, {
        ...bare,
        type: "Lamp",
        name: "Lampe-P",
        lightZoneId: foreignZone,
        status: null,
      }),
    ).toBe("zone_unknown");
    expect((await equipment.list(anna)).find((e) => e.id === mine.id)?.name).toBe("Uhr-P");
  });

  it("P-10 a violation of a database rule other than the name and the zone is not swallowed", async () => {
    const lamp = await made(anna, {
      type: "Lamp",
      name: "Lampe-X",
      lightZoneId: await zoneOf(anna, "Z-U-4"),
    });
    await expect(
      equipment.update(anna, lamp.id, {
        ...bare,
        type: "Lamp",
        name: "Lampe-X",
        lightZoneId: null,
        diameterCm: 5,
        status: null,
      }),
    ).rejects.toThrow();
  });
});

describe("US-QS-32 delete a record in the database", () => {
  it("US-QS-32 deletes the record, the measurements of a lamp with it, and nothing of another record", async () => {
    const lamp = await made(anna, {
      type: "Lamp",
      name: "Lampe-D",
      lightZoneId: await zoneOf(anna, "Z-D-1"),
    });
    const other = await made(anna, {
      type: "Lamp",
      name: "Lampe-D2",
      lightZoneId: await zoneOf(anna, "Z-D-2"),
    });
    for (const id of [lamp.id, other.id])
      await measurements.add(anna, {
        equipmentId: id,
        measuredOn: "2026-10-01",
        lux: 9000,
        distanceCm: null,
        method: null,
      });
    expect(await equipment.delete(anna, lamp.id)).toBe("deleted");
    expect((await equipment.list(anna)).map((e) => e.id)).not.toContain(lamp.id);
    expect((await measurements.list(anna)).map((m) => m.equipmentId)).toEqual(
      expect.arrayContaining([other.id]),
    );
    expect((await measurements.list(anna)).map((m) => m.equipmentId)).not.toContain(lamp.id);
    expect(await equipment.delete(anna, lamp.id)).toBe("not_found");
  });

  it("P-04 another account neither deletes nor sees the record", async () => {
    const mine = await made(anna, { name: "Uhr-DP" });
    expect(await equipment.delete(ben, mine.id)).toBe("not_found");
    expect((await equipment.list(anna)).map((e) => e.id)).toContain(mine.id);
  });

  it("US-QS-32 a pot that holds a plant stays; one that holds none, or only an archived plant, goes with its history", async () => {
    const held = await made(anna, { type: "Pot", name: "Topf-H" });
    const free = await made(anna, { type: "Pot", name: "Topf-F" });
    const stale = await made(anna, { type: "Pot", name: "Topf-S" });
    const sitting = await plant(anna, "Sitzt");
    const gone = await plant(anna, "Weg");
    await placements.place(anna, sitting, held.id, "2026-10-01");
    await placements.place(anna, gone, stale.id, "2026-10-01");
    await specimens.archive(anna, gone, "abgegeben", "2026-10-05");
    expect(await equipment.delete(anna, held.id)).toBe("in_use");
    expect(await placements.currentPot(anna, sitting)).toMatchObject({ id: held.id });
    expect(await equipment.delete(anna, free.id)).toBe("deleted");
    expect(await equipment.delete(anna, stale.id)).toBe("deleted");
    const rest = await withAccount(pool, anna, (c) =>
      c.query("select 1 from pot_placement where pot_id = $1", [stale.id]),
    );
    expect(rest.rowCount).toBe(0);
  });
});
