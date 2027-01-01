import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSpecimenOn } from "./collection/index.ts";
import { countRowsOfSpecies } from "./review-fixtures.ts";
import { assignRole, createAccountWithName } from "./fixtures.ts";
import { migrate, openAdminPool, openPool, testDatabaseUrl, withAccount } from "./kernel/index.ts";
import { ReviewPostgres } from "./catalog/index.ts";

// US-ACC-04, FR-BES-11, P-10: the take-back waits for a write that names the species and is still open. The write
// holds the key lock of the species row (the foreign key of the specimen); `take_back_approval` takes the row lock
// before it counts the other keepers' rows, so it waits for the write and then refuses. This must be real when the
// owner of the tables is NOT a superuser (a superuser bypasses row security, so the normal suite cannot see it).
const run = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
const OWNER = `tb_owner_${run}`;
const DB = `tb_lock_${run}`;
const [keeper, foreign, operator, reviewer] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const speciesId = randomUUID();
let admin: pg.Pool; // superuser on the default database: roles, the scratch database, pg_stat_activity
let scratchAdmin: pg.Pool; // superuser on the scratch database: row counts across accounts (#294)
let owner: pg.Pool;
let reviews: ReviewPostgres;
let caseId = "";

function scratchUrl(user?: string, password?: string): string {
  const url = new URL(testDatabaseUrl());
  if (user) {
    url.username = user;
    url.password = password ?? "";
  }
  url.pathname = `/${DB}`;
  return url.toString();
}

/** Waits until a session of the cluster waits for a lock that the session `pid` holds: the take-back is behind the write. */
async function waitsBehind(pid: number): Promise<void> {
  for (let i = 0; i < 250; i++) {
    const r = await admin.query<{ n: number }>(
      `select count(*)::int as n from pg_stat_activity
        where wait_event_type = 'Lock' and $1 = any(pg_blocking_pids(pid))`,
      [pid],
    );
    if ((r.rows[0]?.n ?? 0) > 0) return;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error("the take-back does not wait for the open write");
}

beforeAll(async () => {
  admin = openAdminPool();
  await migrate(admin); // makes sure the application role exists (cluster-wide)
  await admin.query(`create role ${OWNER} login nosuperuser password 'lock'`);
  await admin.query(`grant pflanzendex_app to ${OWNER} with admin option`);
  await admin.query(`create database ${DB} owner ${OWNER}`);
  owner = openPool(scratchUrl(OWNER, "lock"));
  // Idle clients may be cut off when the scratch database is dropped; that is expected, not an error of the test.
  owner.on("error", () => undefined);
  scratchAdmin = openPool(scratchUrl());
  await migrate(owner);
  reviews = new ReviewPostgres(owner);
  await createAccountWithName(owner, keeper, `Keeper ${run}`);
  await createAccountWithName(owner, foreign, `Foreign ${run}`);
  await createAccountWithName(owner, operator, `Operator ${run}`);
  await createAccountWithName(owner, reviewer, `Reviewer ${run}`);
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
  caseId = await withAccount(owner, keeper, async (c) => {
    const cs = await c.query<{ id: string }>(
      `insert into review_case (account_id, object_kind, object_id, status)
       values ($1, 'species', $2, 'proposal') returning id`,
      [keeper, speciesId],
    );
    await c.query(
      `insert into species (id, genus, latin_name, difficulty, standard_level, light_demand_lux,
         growth_measure, etiolation_signs, success_criteria, created_by)
       values ($1, 'Lockus', 'Lockus take back', 1, 2, 100, 'height', 'v', 'e', 'user')`,
      [speciesId],
    );
    return cs.rows[0]?.id ?? "";
  });
  // The species is approved by a reviewer, as in operation: the case becomes `reviewed` and the species row follows.
  await reviews.decide(reviewer, caseId, "reviewed", null);
});

afterAll(async () => {
  await owner.end();
  await scratchAdmin.end();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`drop role if exists ${OWNER}`);
  await admin.end();
});

describe("US-ACC-04 the take-back waits for an open write of the species (non-superuser owner)", () => {
  it("US-ACC-04 the owner of this scratch database is not a superuser", async () => {
    const r = await owner.query<{ s: boolean }>(
      "select rolsuper as s from pg_roles where rolname = current_user",
    );
    expect(r.rows[0]?.s).toBe(false);
  });

  it("US-ACC-04 a specimen checked in an open transaction holds the species: the take-back waits, counts it and refuses, the species stays approved", async () => {
    let written: (pid: number) => void = () => undefined;
    const writtenSignal = new Promise<number>((resolve) => (written = resolve));
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    // The write inserts the specimen and runs the species check, then keeps its transaction open.
    const writing = withAccount(owner, foreign, async (c) => {
      const row = await createSpecimenOn(c, foreign, {
        speciesId,
        name: `Offen ${run}`,
        marker: null,
        locationId: null,
        caughtAt: null,
      });
      const backend = await c.query<{ pid: number }>("select pg_backend_pid() as pid");
      written(backend.rows[0]?.pid ?? 0);
      await gate;
      return row;
    });
    // A refused check would end the write before it reports; the race below then shows its error instead of hanging.
    const pid = await Promise.race([writtenSignal, writing.then(() => 0)]);
    expect(pid).toBeGreaterThan(0);

    const taking = reviews.takeBack(operator, caseId, "Quelle fehlt");
    await waitsBehind(pid);
    release();
    expect((await writing).speciesId).toBe(speciesId);
    expect(await taking).toEqual({ inUse: { specimens: 1, careProfiles: 0 } });

    expect((await reviews.find(keeper, caseId))?.status).toBe("reviewed");
    expect(await countRowsOfSpecies(scratchAdmin, speciesId)).toEqual({
      specimens: 1,
      profiles: 0,
    });
  });
});
