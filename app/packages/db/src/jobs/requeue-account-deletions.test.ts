import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../kernel/index.ts";
import { JobsPostgres } from "./jobs.ts";

// US-ACC-04 (decided 2026-12-27; issue 3344): an account deletion whose erasure failed with "A correction is decided by a
// reviewer only" went dead and stayed dead, so the keeper's data was never erased. Migration 0039 requeues exactly those
// dead jobs, once. One job per dedupe key (the newest), never a key that has an open job, and no other job.
const BEFORE = "0039";
const MIGRATION = "0039_jobs_requeue_stuck_account_deletions.sql";
const STUCK = "A correction is decided by a reviewer only";
const TYPE = "privacy.delete_account";

let file: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let fixture: Pool;
let applied: string[] = [];
const madeDirs: string[] = [];
const id = Object.fromEntries(
  [
    "olderSameKey",
    "newerSameKey",
    "openSameKey",
    "queuedSameKey",
    "otherError",
    "otherType",
    "noKey",
  ].map((name) => [name, randomUUID()]),
) as Record<string, string>;

type Seed = {
  name: string;
  type: string;
  key: string | null;
  status: string;
  lastError: string | null;
  finishedDaysAgo: number | null;
};

const SEED: Seed[] = [
  {
    name: "olderSameKey",
    type: TYPE,
    key: "same",
    status: "dead",
    lastError: STUCK,
    finishedDaysAgo: 3,
  },
  {
    name: "newerSameKey",
    type: TYPE,
    key: "same",
    status: "dead",
    lastError: STUCK,
    finishedDaysAgo: 2,
  },
  {
    name: "openSameKey",
    type: TYPE,
    key: "open",
    status: "dead",
    lastError: STUCK,
    finishedDaysAgo: 1,
  },
  {
    name: "queuedSameKey",
    type: TYPE,
    key: "open",
    status: "queued",
    lastError: null,
    finishedDaysAgo: null,
  },
  {
    name: "otherError",
    type: TYPE,
    key: "other",
    status: "dead",
    lastError: "Keycloak is down",
    finishedDaysAgo: 1,
  },
  {
    name: "otherType",
    type: "privacy.export_account",
    key: "export",
    status: "dead",
    lastError: STUCK,
    finishedDaysAgo: 1,
  },
  { name: "noKey", type: TYPE, key: null, status: "dead", lastError: STUCK, finishedDaysAgo: 1 },
];

/** The state 0038 leaves behind: dead account deletions with the stuck error, next to jobs that must not move. */
async function seed(db: Pool) {
  for (const s of SEED)
    await db.query(
      `insert into job (id, type, dedupe_key, status, attempts, max_attempts, last_error, created_at, finished_at)
       values ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(days => coalesce($8, 0)),
               case when $8::int is null then null else now() - make_interval(days => $8::int) end)`,
      [
        id[s.name],
        s.type,
        s.key,
        s.status,
        s.status === "queued" ? 0 : 1,
        12,
        s.lastError,
        s.finishedDaysAgo,
      ],
    );
}

const statusOf = async (name: string) =>
  (
    await fixture.query<{
      status: string;
      attempts: number;
      finished_at: Date | null;
      run_at: Date;
    }>("select status, attempts, finished_at, run_at from job where id = $1", [id[name]])
  ).rows[0];

beforeAll(async () => {
  file = await createFileDatabase("requeuejob");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  fixture.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "requeuejob-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < BEFORE))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(owner, { directory: dir });
  await seed(fixture);
  applied = await migrate(owner);
}, 120_000);

afterAll(async () => {
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
  await owner?.end();
  await fixture?.end();
  await file?.drop();
});

describe("US-ACC-04 the stuck account deletions come back (migration 0039)", () => {
  it("US-ACC-04 the migration is applied once, after the migrations of the previous app version", () => {
    // Later migrations (0040 and on) are pending in the same run; this one comes first and only once.
    expect(applied[0]).toBe(MIGRATION);
    expect(applied.filter((name) => name === MIGRATION)).toEqual([MIGRATION]);
  });

  it("US-ACC-04 the newest dead account deletion of the stuck error is queued again, from zero attempts", async () => {
    expect(await statusOf("newerSameKey")).toMatchObject({
      status: "queued",
      attempts: 0,
      finished_at: null,
    });
  });

  it("US-ACC-04 a dead account deletion without a dedupe key is queued again", async () => {
    expect(await statusOf("noKey")).toMatchObject({
      status: "queued",
      attempts: 0,
      finished_at: null,
    });
  });

  it("US-ACC-04 the requeued job is due now, so the next worker claims it", async () => {
    const runAt = (await statusOf("newerSameKey"))?.run_at.getTime() ?? 0;
    expect(Math.abs(runAt - Date.now())).toBeLessThan(10 * 60_000);
  });

  it("US-ACC-04 only one dead job per dedupe key is requeued; the older one stays dead", async () => {
    expect(await statusOf("olderSameKey")).toMatchObject({ status: "dead" });
  });

  it("US-ACC-04 a key with an open job stays dead, and the open job is left as it is", async () => {
    expect(await statusOf("openSameKey")).toMatchObject({ status: "dead" });
    expect(await statusOf("queuedSameKey")).toMatchObject({ status: "queued" });
  });

  it("US-ACC-04 the jobs with another error or another type stay dead", async () => {
    expect(await statusOf("otherError")).toMatchObject({ status: "dead" });
    expect(await statusOf("otherType")).toMatchObject({ status: "dead" });
  });

  it("US-ACC-04 the requeued jobs are handed out by the job queue", async () => {
    const jobs = new JobsPostgres(owner);
    const claimed: string[] = [];
    for (let i = 0; i < 10; i++) {
      const job = await jobs.claim("requeue-test-worker", new Date(), 60_000);
      if (!job) break;
      claimed.push(job.id);
    }
    expect(claimed).toEqual(expect.arrayContaining([id.newerSameKey, id.noKey]));
    expect(claimed).not.toContain(id.olderSameKey);
    expect(claimed).not.toContain(id.otherError);
  });
});
