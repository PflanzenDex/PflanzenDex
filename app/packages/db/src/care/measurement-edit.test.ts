import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SpecimenPostgres } from "../collection/index.ts";
import { createFixtureSpeciesAt } from "../fixtures.ts";
import { migrate, withAccount, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { MeasurementsPostgres } from "./index.ts";

// US-WAC-08, P-04: correction, deletion and restore of a measurement per account (real PostgreSQL, `make db-up`).
// Deliberate cross-tenant cleanup needs the superuser (as in measurements.test.ts, #294).
let pool: Pool;
let admin: Pool;
let measurements: MeasurementsPostgres;
const anna = randomUUID();
const ben = randomUUID();
let specimenAnna = "";
let specimenBen = "";
const PHOTO = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp";

async function specimen(account: string, name: string, species: string): Promise<string> {
  const z = await new SpecimenPostgres(pool).create(account, {
    speciesId: species,
    name,
    marker: null,
    locationId: null,
    caughtAt: null,
  });
  if (typeof z === "string") throw new Error(z);
  return z.id;
}

/** A measurement with a photo name, as the account would have it after `measurement.photo`. */
async function seedRow(account: string, specimenId: string, date = "2026-10-01") {
  const z = await measurements.create(account, {
    specimenId,
    date,
    value: 10,
    quality: "etiolated",
    note: "Im Fenster",
    ratedBy: "ai_adopted",
  });
  if (typeof z === "string") throw new Error(z);
  await measurements.setPhoto(account, z.id, PHOTO);
  return { ...z, photo: PHOTO };
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  const species = await createFixtureSpeciesAt();
  measurements = new MeasurementsPostgres(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  specimenAnna = await specimen(anna, "Anna Pflanze", species);
  specimenBen = await specimen(ben, "Ben Pflanze", species);
});

afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

describe("US-WAC-08 correction of a measurement (database)", () => {
  it("US-WAC-08 sets date and value and keeps id, quality, note, photo and rater", async () => {
    const row = await seedRow(anna, specimenAnna);
    const r = await measurements.correct(anna, row.id, { date: "2026-09-30", value: 12.5 });
    expect(r).toEqual({ ...row, date: "2026-09-30", value: 12.5 });
  });

  it("US-WAC-08 a foreign measurement is not corrected: null, and the row keeps its values", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.correct(ben, row.id, { date: "2026-09-30", value: 1 })).toBeNull();
    expect(await measurements.get(anna, row.id)).toEqual(row);
  });
});

describe("US-WAC-08 deletion and restore of a measurement (database)", () => {
  it("US-WAC-08 removes a measurement and returns the row it had", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.remove(anna, row.id)).toEqual(row);
    expect(await measurements.get(anna, row.id)).toBeNull();
  });

  it("US-WAC-08 a foreign measurement is not removed: null, and it stays", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.remove(ben, row.id)).toBeNull();
    expect(await measurements.get(anna, row.id)).toEqual(row);
  });

  it("US-WAC-08 restores the deleted row with its id, values and photo name", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id);
    expect(await measurements.restore(anna, row)).toEqual(row);
    expect(await measurements.get(anna, row.id)).toEqual(row);
  });

  it("US-WAC-08 a same-day restore is written: a day may hold several measurements (FR-WAC-07)", async () => {
    const row = await seedRow(anna, specimenAnna, "2026-10-02");
    await measurements.remove(anna, row.id);
    await seedRow(anna, specimenAnna, "2026-10-02");
    expect(await measurements.restore(anna, row)).toEqual(row);
  });

  it("US-WAC-08 restore gives id_taken while the id exists in the account", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.restore(anna, row)).toBe("id_taken");
  });

  it("US-WAC-08 restore gives id_taken for an id of another account and leaves that row alone", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.restore(ben, { ...row, specimenId: specimenBen })).toBe("id_taken");
    expect(await measurements.get(anna, row.id)).toEqual(row);
    expect(await measurements.get(ben, row.id)).toBeNull();
  });

  it("US-WAC-08 restore gives specimen_unknown for a specimen of another account and writes nothing", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id);
    expect(await measurements.restore(ben, row)).toBe("specimen_unknown");
    expect(await measurements.get(anna, row.id)).toBeNull();
    expect(await measurements.get(ben, row.id)).toBeNull();
  });
});
