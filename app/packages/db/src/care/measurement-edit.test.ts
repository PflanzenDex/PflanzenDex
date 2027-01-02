import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SpecimenPostgres } from "../collection/index.ts";
import { createFixtureReviewedSpeciesAt } from "../fixtures.ts";
import { migrate, withAccount, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { MeasurementsPostgres } from "./index.ts";
import type { MeasurementRow } from "./measurements.ts";

// US-WAC-08, P-04: correction, deletion and restore of a measurement per account (real PostgreSQL, `make db-up`).
// Deliberate cross-tenant cleanup and observation need the superuser (as in measurements.test.ts, #294).
let pool: Pool;
let admin: Pool;
let measurements: MeasurementsPostgres;
const anna = randomUUID();
const ben = randomUUID();
let specimenAnna = "";
let specimenBen = "";
const PHOTO = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d.webp";
const DELETED_AT = new Date("2026-10-02T20:00:00.123Z");
const LATER = new Date("2026-10-02T21:00:00.456Z");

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

/** The values a restore takes from the client (the photo and the first-created time are not among them). */
function valuesOf({ photo: _photo, ...values }: MeasurementRow) {
  void _photo;
  return values;
}

/** The tombstone of a deleted measurement, read as the superuser (the row rules hide it from the account). */
async function tombstone(id: string) {
  const r = await admin.query<{
    account_id: string;
    photo: string | null;
    created_at: Date;
    deleted_at: Date;
  }>("select account_id, photo, created_at, deleted_at from measurement_deleted where id = $1", [
    id,
  ]);
  return r.rows[0] ?? null;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  const species = await createFixtureReviewedSpeciesAt();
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

describe("US-WAC-08 deletion keeps a tombstone until the purge (database)", () => {
  it("US-WAC-08 removes a measurement and returns the row it had", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.remove(anna, row.id, DELETED_AT)).toEqual(row);
    expect(await measurements.get(anna, row.id)).toBeNull();
  });

  it("US-WAC-08 the deletion keeps the photo name, the first-created time and the time of the deletion", async () => {
    const row = await seedRow(anna, specimenAnna);
    const created = await admin.query<{ created_at: Date }>(
      "select created_at from measurement where id = $1",
      [row.id],
    );
    await measurements.remove(anna, row.id, DELETED_AT);
    expect(await tombstone(row.id)).toEqual({
      account_id: anna,
      photo: PHOTO,
      created_at: created.rows[0]?.created_at,
      deleted_at: DELETED_AT,
    });
  });

  it("US-WAC-08 a foreign measurement is not removed: null, and it stays with no tombstone", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.remove(ben, row.id, DELETED_AT)).toBeNull();
    expect(await measurements.get(anna, row.id)).toEqual(row);
    expect(await tombstone(row.id)).toBeNull();
  });

  it("US-WAC-08 another account does not see the tombstone of a deleted measurement", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    const seen = await withAccount(pool, ben, (c) =>
      c.query("select id from measurement_deleted where id = $1", [row.id]),
    );
    expect(seen.rows).toEqual([]);
  });
});

describe("US-WAC-08 restore takes back a deleted measurement (database)", () => {
  it("US-WAC-08 restores the deleted row with its id, values and photo name from the tombstone", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    expect(await measurements.restore(anna, valuesOf(row))).toEqual(row);
    expect(await measurements.get(anna, row.id)).toEqual(row);
    expect(await tombstone(row.id)).toBeNull();
  });

  it("US-WAC-08 the restore keeps the first-created time of the deleted row, so the day's order does not change", async () => {
    const row = await seedRow(anna, specimenAnna, "2026-10-02");
    const createdAt = async () =>
      (
        await admin.query<{ created_at: Date }>(
          "select created_at from measurement where id = $1",
          [row.id],
        )
      ).rows[0]?.created_at;
    const before = await createdAt();
    await measurements.remove(anna, row.id, DELETED_AT);
    expect(await tombstone(row.id)).toMatchObject({ created_at: before });
    await measurements.restore(anna, valuesOf(row));
    expect(await createdAt()).toEqual(before);
  });

  it("US-WAC-08 a same-day restore is written: a day may hold several measurements (FR-WAC-07)", async () => {
    const row = await seedRow(anna, specimenAnna, "2026-10-02");
    await measurements.remove(anna, row.id, DELETED_AT);
    await seedRow(anna, specimenAnna, "2026-10-02");
    expect(await measurements.restore(anna, valuesOf(row))).toEqual(row);
  });

  it("US-WAC-08 restore gives id_taken while the id exists in the account", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.restore(anna, valuesOf(row))).toBe("id_taken");
  });

  it("US-WAC-08 restore gives id_taken for an id of another account and leaves that row alone", async () => {
    const row = await seedRow(anna, specimenAnna);
    expect(await measurements.restore(ben, { ...valuesOf(row), specimenId: specimenBen })).toBe(
      "id_taken",
    );
    expect(await measurements.get(anna, row.id)).toEqual(row);
    expect(await measurements.get(ben, row.id)).toBeNull();
  });

  it("US-WAC-08 restore of an id that was never deleted gives not_found and writes nothing", async () => {
    const values = valuesOf(await seedRow(anna, specimenAnna));
    const never = { ...values, id: randomUUID() };
    expect(await measurements.restore(anna, never)).toBe("not_found");
    expect(await measurements.get(anna, never.id)).toBeNull();
  });

  it("US-WAC-08 another account cannot restore a deleted row: not_found, and the tombstone and the owner's restore stay", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    expect(await measurements.restore(ben, { ...valuesOf(row), specimenId: specimenBen })).toBe(
      "not_found",
    );
    expect(await tombstone(row.id)).toMatchObject({ account_id: anna, photo: PHOTO });
    expect(await measurements.get(ben, row.id)).toBeNull();
    expect(await measurements.restore(anna, valuesOf(row))).toEqual(row);
  });

  it("US-WAC-08 restore gives specimen_unknown for a specimen of another account and keeps the tombstone", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    expect(await measurements.restore(ben, valuesOf(row))).toBe("specimen_unknown");
    expect(await measurements.get(anna, row.id)).toBeNull();
    expect(await measurements.get(ben, row.id)).toBeNull();
    expect(await tombstone(row.id)).not.toBeNull();
  });
});

describe("US-WAC-08 the purge drops a deleted row for good (database)", () => {
  it("US-WAC-08 drops the tombstone and hands the photo name to the removal", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    const removed: string[] = [];
    const done = await measurements.purgeDeleted(anna, row.id, DELETED_AT, async (photo) => {
      removed.push(photo);
    });
    expect(done).toBe(true);
    expect(removed).toEqual([PHOTO]);
    expect(await tombstone(row.id)).toBeNull();
    expect(await measurements.restore(anna, valuesOf(row))).toBe("not_found");
  });

  it("US-WAC-08 a row without photo is dropped without a removal", async () => {
    const plain = await measurements.create(anna, {
      specimenId: specimenAnna,
      date: "2026-10-01",
      value: 12,
      quality: "healthy",
      note: null,
      ratedBy: "keeper",
    });
    if (typeof plain === "string") throw new Error(plain);
    await measurements.remove(anna, plain.id, DELETED_AT);
    const removed: string[] = [];
    expect(
      await measurements.purgeDeleted(anna, plain.id, DELETED_AT, async (p) => {
        removed.push(p);
      }),
    ).toBe(true);
    expect(removed).toEqual([]);
    expect(await tombstone(plain.id)).toBeNull();
  });

  it("US-WAC-08 a removal that fails keeps the tombstone, so the job can try again", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    await expect(
      measurements.purgeDeleted(anna, row.id, DELETED_AT, async () => {
        throw new Error("object store down");
      }),
    ).rejects.toThrow("object store down");
    expect(await tombstone(row.id)).toMatchObject({ photo: PHOTO });
    expect(await measurements.purgeDeleted(anna, row.id, DELETED_AT, async () => undefined)).toBe(
      true,
    );
    expect(await tombstone(row.id)).toBeNull();
  });

  it("US-WAC-08 a purge of another account's row, or of another deletion, does nothing", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    const removed: string[] = [];
    const record = async (p: string) => {
      removed.push(p);
    };
    expect(await measurements.purgeDeleted(ben, row.id, DELETED_AT, record)).toBe(false);
    expect(await measurements.purgeDeleted(anna, row.id, LATER, record)).toBe(false);
    expect(removed).toEqual([]);
    expect(await tombstone(row.id)).toMatchObject({ photo: PHOTO });
  });

  it("US-WAC-08 a purge after the restore does nothing: the row is live again with its photo", async () => {
    const row = await seedRow(anna, specimenAnna);
    await measurements.remove(anna, row.id, DELETED_AT);
    await measurements.restore(anna, valuesOf(row));
    const removed: string[] = [];
    expect(
      await measurements.purgeDeleted(anna, row.id, DELETED_AT, async (p) => {
        removed.push(p);
      }),
    ).toBe(false);
    expect(removed).toEqual([]);
    expect(await measurements.get(anna, row.id)).toEqual(row);
  });
});
