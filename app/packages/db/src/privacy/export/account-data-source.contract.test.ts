import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  fillAccountWithFixtures,
  migrate,
  openFixturePool,
  openOwnerPool,
} from "../../kernel/index.ts";
import { FIXTURES, createFixtureSpeciesAt } from "../../fixtures.ts";
import {
  attachEventPhoto,
  attachPhotos,
  createCatalogContributions,
  removeCatalogContributions,
} from "../../erasure-fixtures.ts";
import { AccountDataPostgres } from "./data-export.ts";
import { accountTables, NOT_EXPORTED } from "./tables.ts";

let pool: Pool;
let admin: Pool;
const mine = randomUUID();
const other = randomUUID();
const shared = randomUUID();
const proposal = randomUUID();

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  await createFixtureSpeciesAt();
  for (const id of [mine, other]) await admin.query("insert into account (id) values ($1)", [id]);
  await fillAccountWithFixtures(pool, FIXTURES, mine, admin);
  await fillAccountWithFixtures(pool, FIXTURES, other, admin);
  await attachPhotos(admin, mine, ["m-photo.webp", "w-photo.webp"]);
  await createCatalogContributions(admin, mine, { shared, proposal });
});
afterAll(async () => {
  await removeCatalogContributions(admin, [shared, proposal], [mine, other]);
  await admin.end();
  await pool.end();
});

describe("US-ACC-04 AccountDataSource: export of all own data", () => {
  it("US-ACC-04 holds a row for every table with an account id, and only the own rows", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    const expected = (await accountTables(pool)).map((t) => t.name);
    expect(Object.keys(snapshot?.tables ?? {})).toEqual(expect.arrayContaining(expected));
    for (const name of expected) expect(snapshot?.tables[name]?.length, name).toBeGreaterThan(0);
    const foreign = JSON.stringify(snapshot).includes(other);
    expect(foreign).toBe(false);
  });

  it("US-ACC-04 is reproducible: the same data gives the same snapshot", async () => {
    const source = new AccountDataPostgres(pool);
    expect(JSON.stringify(await source.read(mine))).toBe(JSON.stringify(await source.read(mine)));
  });

  it("US-ACC-04 leaves out credentials of the delivery channel and the tables with a stated reason", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    const channel = snapshot?.tables["delivery_channel"]?.[0] ?? {};
    expect(Object.keys(channel)).not.toEqual(expect.arrayContaining(["endpoint"]));
    expect(Object.keys(channel)).not.toEqual(expect.arrayContaining(["p256dh"]));
    expect(Object.keys(channel)).not.toEqual(expect.arrayContaining(["auth"]));
    for (const name of Object.keys(NOT_EXPORTED)) expect(snapshot?.tables[name]).toBeUndefined();
  });

  it("US-ACC-04 answers null for an account that does not exist", async () => {
    expect(await new AccountDataPostgres(pool).read(randomUUID())).toBeNull();
  });

  it("US-ACC-04 names the stored photos of measurements and wishes, and the species the keeper contributed", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    expect(snapshot?.photos).toEqual(
      expect.arrayContaining([
        { table: "measurement", column: "photo", name: "m-photo.webp" },
        { table: "wish", column: "image_object", name: "w-photo.webp" },
      ]),
    );
    const species = (snapshot?.tables["species"] ?? []).map((r) => r["id"]);
    expect(species).toEqual(expect.arrayContaining([shared, proposal]));
  });

  it("US-VAR-07 the export carries the variegation events and their photo names, and none of another account", async () => {
    await attachEventPhoto(admin, mine, "v-photo.webp");
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    const rows = snapshot?.tables["variegation_event"] ?? [];
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).toContain("reverted_green_leaf");
    expect(JSON.stringify(rows)).not.toContain(other);
    expect(snapshot?.photos).toEqual(
      expect.arrayContaining([
        { table: "variegation_event", column: "photo", name: "v-photo.webp" },
      ]),
    );
  });

  it("US-MON-09 the export carries the fertilizing entries of the keeper, and none of another account", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    const rows = snapshot?.tables["fertilizing_log"] ?? [];
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows[0])).toContain("2026-10-10");
    expect(JSON.stringify(rows)).not.toContain(other);
  });

  it("US-ENT-12 the export carries the Später records of the keeper (DM-ENT-02), and none of another account", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    const rows = snapshot?.tables["discover_postponement"] ?? [];
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain(other);
  });

  it("US-KI-07 the export carries the client name column of the log entries and drafts, and none of another account", async () => {
    const snapshot = await new AccountDataPostgres(pool).read(mine);
    for (const table of ["ai_log", "ai_draft"]) {
      const rows = snapshot?.tables[table] ?? [];
      expect(rows.length, table).toBeGreaterThan(0);
      expect(Object.keys(rows[0] ?? {}), table).toContain("client_name");
      expect(JSON.stringify(rows)).not.toContain(other);
    }
  });
});
