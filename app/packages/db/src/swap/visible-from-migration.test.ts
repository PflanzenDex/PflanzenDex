import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../kernel/index.ts";

// US-TAU-03, US-DEV-07, issue 2768: migration 0019 adds `swap.visible_from`. The rows that exist keep their real request
// time as the instant the giver sees them (the giver's `requestedAt` stays right, P-08), not the time of the migration.
// This file seeds a scratch database with swap rows as migration 0018 leaves them (as superuser: the seed writes data),
// migrates it to the end as the owner (the plain role of deploy) and reads the rows as superuser.
const FIRST_NEW = "0019_"; // the migration under test; everything before it is the state the legacy rows are written for
const uid = (n: number) => `a2768000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANNA, BEN] = [uid(1), uid(2)];
const OFFER = uid(3);
const SWAP = uid(4);
const REQUESTED = "2026-03-01T10:00:00.000Z"; // the legacy request time: it must survive the migration

let file: Awaited<ReturnType<typeof createFileDatabase>> | undefined;
let owner: Pool; // the migration runner: the owner role of the scratch database, as in deploy
let fixture: Pool; // superuser of the scratch database: seeds it and reads what the owner's row rules hide
const madeDirs: string[] = [];

/** The legacy request, as migration 0018 leaves it: a giver's and a recipient's row with the time of the request. */
async function seedLegacyRequest(db: Pool): Promise<void> {
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    for (const id of [ANNA, BEN]) await c.query("insert into account (id) values ($1)", [id]);
    for (const [role, account, other] of [
      ["giver", ANNA, BEN],
      ["recipient", BEN, ANNA],
    ] as const) {
      await c.query(
        `insert into public.swap (account_id, swap_id, role, other_id, offer_id, type, mode, requested_at, updated_at)
         values ($1, $2, $3, $4, $5, 'cutting', 'give_away', $6, $6)`,
        [account, SWAP, role, other, OFFER, REQUESTED],
      );
    }
    await c.query("commit");
  } finally {
    c.release();
  }
}

beforeAll(async () => {
  file = await createFileDatabase("swapvisible");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  const before = mkdtempSync(join(tmpdir(), "swap-visible-"));
  madeDirs.push(before);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((name) => name < FIRST_NEW))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(before, f));
  await migrate(owner, { directory: before });
  await seedLegacyRequest(fixture);
  await migrate(owner);
}, 120_000);

afterAll(async () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
  await owner?.end();
  await fixture?.end();
  await file?.drop();
});

describe("US-TAU-03 migration 0019 keeps the real request time of the rows that exist (issue 2768)", () => {
  it("US-TAU-03 an existing request keeps its requested_at as visible_from on both sides, not the migration time", async () => {
    const r = await fixture.query<{ role: string; requested_at: Date; visible_from: Date }>(
      `select role, requested_at, visible_from from public.swap where swap_id = $1 order by role`,
      [SWAP],
    );
    expect(r.rows).toHaveLength(2);
    for (const row of r.rows) {
      expect(row.visible_from.getTime()).toBe(Date.parse(REQUESTED));
      expect(row.visible_from.getTime()).toBe(row.requested_at.getTime());
    }
  });

  it("US-TAU-03 the column is filled from now on: not null, with the database clock as the default", async () => {
    const r = await fixture.query<{ is_nullable: string; column_default: string | null }>(
      `select is_nullable, column_default from information_schema.columns
        where table_schema = 'public' and table_name = 'swap' and column_name = 'visible_from'`,
    );
    expect(r.rows[0]).toEqual({ is_nullable: "NO", column_default: "now()" });
  });

  it("US-DEV-07 a row written without visible_from, as the previous app version writes it, is visible at once", async () => {
    const c = await fixture.connect();
    try {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      await c.query(
        `insert into public.swap (account_id, swap_id, role, other_id, offer_id, type, mode)
         values ($1, $2, 'giver', $3, $4, 'cutting', 'give_away')`,
        [ANNA, uid(5), BEN, uid(6)],
      );
      await c.query("commit");
    } finally {
      c.release();
    }
    const r = await fixture.query<{ visible_from: Date }>(
      `select visible_from from public.swap where swap_id = $1`,
      [uid(5)],
    );
    expect(r.rows[0]?.visible_from.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("US-DEV-07 running the migrations again changes nothing", async () => {
    expect(await migrate(owner)).toEqual([]);
  });
});
