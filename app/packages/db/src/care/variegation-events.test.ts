import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SpecimenPostgres } from "../collection/index.ts";
import { createFixtureReviewedSpeciesAt } from "../fixtures.ts";
import { migrate, withAccount, openOwnerPool, openFixturePool } from "../kernel/index.ts";
import { VariegationPostgres } from "./index.ts";

// US-VAR-07, DM-VAR-04, P-04: variegation events per account (real PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cross-tenant cleanup of FORCE-d tables: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
let events: VariegationPostgres;
const anna = randomUUID();
const ben = randomUUID();
let plantAnna = "";
let plantBen = "";
let species = "";

const values = (extra: Record<string, unknown> = {}) => ({
  specimenId: plantAnna,
  date: "2026-10-03",
  type: "reverted_green_leaf" as const,
  note: null,
  ...extra,
});

async function plant(account: string, name: string): Promise<string> {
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

const made = async (extra: Record<string, unknown> = {}) => {
  const row = await events.create(anna, values(extra));
  if (typeof row === "string") throw new Error(row);
  return row;
};
const target = (eventId: string) => ({ specimenId: plantAnna, eventId });

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  species = await createFixtureReviewedSpeciesAt();
  events = new VariegationPostgres(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  plantAnna = await plant(anna, "Anna Pflanze");
  plantBen = await plant(ben, "Ben Pflanze");
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

describe("US-VAR-07 variegation events in the database", () => {
  it("US-VAR-07 stores every type and lists the newest date first, the one created last on a tie", async () => {
    const older = await made({ date: "2026-09-01", type: "all_white_leaf" });
    const first = await made({ date: "2026-10-05", type: "half_moon_leaf" });
    const second = await made({ date: "2026-10-05", type: "variegated_leaf", note: "schön" });
    await made({ date: "2026-08-01", type: "cut_back_node" });
    const listed = await events.list(anna, plantAnna);
    expect(listed.map((e) => e.id).slice(0, 3)).toEqual([second.id, first.id, older.id]);
    expect(listed[0]).toMatchObject({
      date: "2026-10-05",
      type: "variegated_leaf",
      note: "schön",
      photo: null,
    });
    expect(typeof listed[0]?.createdAt).toBe("string");
  });

  it("US-VAR-07 another account can neither read, change nor delete an event (P-04)", async () => {
    const mine = await made();
    expect(await events.list(ben, plantAnna)).toEqual([]);
    expect(await events.find(ben, plantAnna, mine.id)).toBeNull();
    const change = { date: "2026-10-04", type: "all_white_leaf", note: null, removePhoto: true };
    expect(await events.update(ben, plantAnna, mine.id, change as never)).toBeNull();
    expect(await events.setPhoto(ben, target(mine.id), "b.webp", { replace: true })).toBeNull();
    expect(await events.remove(ben, plantAnna, mine.id)).toBeNull();
    expect(await events.find(anna, plantAnna, mine.id)).toMatchObject({ photo: null });
  });

  it("US-VAR-07 a plant of another account is unknown for a create and writes nothing (P-04)", async () => {
    expect(await events.create(anna, values({ specimenId: plantBen }))).toBe("specimen_unknown");
    expect(await events.list(ben, plantBen)).toEqual([]);
  });

  it("US-VAR-07 sets a photo, replaces it only when asked, and names the replaced object", async () => {
    const row = await made();
    expect(await events.setPhoto(anna, target(row.id), "one.webp", { replace: false })).toEqual({
      previous: null,
    });
    expect(await events.setPhoto(anna, target(row.id), "two.webp", { replace: false })).toBeNull();
    expect(await events.setPhoto(anna, target(row.id), "two.webp", { replace: true })).toEqual({
      previous: "one.webp",
    });
    expect(await events.find(anna, plantAnna, row.id)).toMatchObject({ photo: "two.webp" });
  });

  it("US-VAR-07 a correction changes date, type and note and can drop the photo, naming it", async () => {
    const row = await made();
    await events.setPhoto(anna, target(row.id), "gone.webp", { replace: false });
    const change = { date: "2026-10-01", type: "cut_back_node", note: "neu" } as const;
    const kept = await events.update(anna, plantAnna, row.id, { ...change, removePhoto: false });
    expect(kept).toMatchObject({ row: { ...change, photo: "gone.webp" }, removedPhoto: null });
    const dropped = await events.update(anna, plantAnna, row.id, { ...change, removePhoto: true });
    expect(dropped).toMatchObject({ row: { photo: null }, removedPhoto: "gone.webp" });
  });

  it("US-VAR-07 removing an event names its photo; the same id again deletes nothing", async () => {
    const row = await made();
    await events.setPhoto(anna, target(row.id), "last.webp", { replace: false });
    expect(await events.remove(anna, plantAnna, row.id)).toEqual({ photo: "last.webp" });
    expect(await events.remove(anna, plantAnna, row.id)).toBeNull();
  });

  it("US-VAR-07 an event of one plant is not reachable through another plant of the same account", async () => {
    const row = await made();
    const other = await plant(anna, "Anna zweite Pflanze");
    expect(await events.find(anna, other, row.id)).toBeNull();
    expect(await events.remove(anna, other, row.id)).toBeNull();
    expect(await events.find(anna, plantAnna, row.id)).not.toBeNull();
  });

  it("US-VAR-07 friends' read selects type and date only, per plant (US-SOZ-04, P-05)", async () => {
    const row = await made({ date: "2026-12-01", note: "nur für mich" });
    await events.setPhoto(anna, target(row.id), "secret.webp", { replace: false });
    const shared = await events.sharedOf(anna, [plantAnna]);
    expect(shared.get(plantAnna)?.[0]).toEqual({
      type: "reverted_green_leaf",
      date: "2026-12-01",
    });
    expect((await events.sharedOf(ben, [plantAnna])).size).toBe(0);
  });

  it("US-VAR-07 the type, note and photo name limits are enforced by the database too", async () => {
    const insert = (column: string, value: string) =>
      withAccount(pool, anna, (c) =>
        c.query(
          `insert into variegation_event (account_id, specimen_id, date, type, ${column})
           values ($1, $2, '2026-10-03', 'half_moon_leaf', $3)`,
          [anna, plantAnna, value],
        ),
      );
    await expect(insert("note", "a".repeat(501))).rejects.toThrow(/variegation_event_note_check/);
    await expect(insert("photo", "../x.webp")).rejects.toThrow(/variegation_event_photo_check/);
    await expect(
      withAccount(pool, anna, (c) =>
        c.query(
          "insert into variegation_event (account_id, specimen_id, date, type) values ($1, $2, '2026-10-03', 'other')",
          [anna, plantAnna],
        ),
      ),
    ).rejects.toThrow(/variegation_event_type_check/);
  });
});

describe("US-VAR-08 the events of all plants of an account", () => {
  it("US-VAR-08 reads every plant in one step, newest first, and never another account's events (P-04)", async () => {
    const other = await plant(anna, "Anna Zweite");
    const older = await made({ date: "2027-01-02", type: "all_white_leaf" });
    const newer = await made({ specimenId: other, date: "2027-01-03" });
    const foreign = await events.create(ben, values({ specimenId: plantBen, date: "2027-01-04" }));
    if (typeof foreign === "string") throw new Error(foreign);

    const mine = await events.listAll(anna);
    expect(mine.slice(0, 2).map((e) => [e.id, e.specimenId])).toEqual([
      [newer.id, other],
      [older.id, plantAnna],
    ]);
    expect(mine.map((e) => e.id)).not.toContain(foreign.id);
    expect((await events.listAll(ben)).map((e) => e.id)).toEqual([foreign.id]);
  });
});
