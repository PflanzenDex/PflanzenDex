import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../kernel/index.ts";
import { JobsPostgres } from "./jobs.ts";

// US-ACC-04 (assumption, issue 3352): an account deletion whose erasure failed on the foreign key of a merged case or of a
// seed cultivar's parent went dead and stayed dead. Migration 0040 requeues exactly those dead jobs, once: one job per
// dedupe key (the newest), never a key that has an open job, and no other error or type.
const BEFORE = "0040";
const MIGRATION = "0040_catalog_merge_target_erasure.sql";
const MERGED =
  'update or delete on table "species" violates RESTRICT setting of foreign key constraint "review_case_merged_into_fkey" on table "review_case"';
const PARENT =
  'update or delete on table "species" violates foreign key constraint "species_parent_species_id_fkey" on table "species"';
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
    "noKey",
    "otherError",
    "otherSpeciesError",
    "correctionError",
    "otherType",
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
    lastError: PARENT,
    finishedDaysAgo: 3,
  },
  {
    name: "newerSameKey",
    type: TYPE,
    key: "same",
    status: "dead",
    lastError: MERGED,
    finishedDaysAgo: 2,
  },
  {
    name: "openSameKey",
    type: TYPE,
    key: "open",
    status: "dead",
    lastError: MERGED,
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
  { name: "noKey", type: TYPE, key: null, status: "dead", lastError: PARENT, finishedDaysAgo: 1 },
  {
    name: "otherError",
    type: TYPE,
    key: "other",
    status: "dead",
    lastError: "Keycloak is down",
    finishedDaysAgo: 1,
  },
  {
    name: "otherSpeciesError",
    type: TYPE,
    key: "species",
    status: "dead",
    lastError:
      'update or delete on table "species" violates foreign key constraint "some_other_fkey" on table "species"',
    finishedDaysAgo: 1,
  },
  {
    name: "correctionError",
    type: TYPE,
    key: "correction",
    status: "dead",
    lastError: "A correction is decided by a reviewer only",
    finishedDaysAgo: 1,
  },
  {
    name: "otherType",
    type: "privacy.export_account",
    key: "export",
    status: "dead",
    lastError: MERGED,
    finishedDaysAgo: 1,
  },
];

/** The state 0039 leaves behind: dead account deletions with the two foreign key errors, next to jobs that must not move. */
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
  file = await createFileDatabase("requeuemerge");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  fixture.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "requeuemerge-"));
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

describe("US-ACC-04 the account deletions stuck on a merged case or a cultivar come back (migration 0040, issue 3352)", () => {
  it("US-ACC-04 the migration is applied once, after the migrations of the previous app version", () => {
    // Later migrations (after 0040) are pending in the same run; this one comes first and only once.
    expect(applied[0]).toBe(MIGRATION);
    expect(applied.filter((name) => name === MIGRATION)).toEqual([MIGRATION]);
  });

  it("US-ACC-04 the newest dead account deletion of the merged-case error is queued again, from zero attempts", async () => {
    expect(await statusOf("newerSameKey")).toMatchObject({
      status: "queued",
      attempts: 0,
      finished_at: null,
    });
  });

  it("US-ACC-04 a dead account deletion of the cultivar-parent error without a dedupe key is queued again", async () => {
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

  it("US-ACC-04 the jobs with another error, another species error, the correction error or another type stay dead", async () => {
    expect(await statusOf("otherError")).toMatchObject({ status: "dead" });
    expect(await statusOf("otherSpeciesError")).toMatchObject({ status: "dead" });
    expect(await statusOf("correctionError")).toMatchObject({ status: "dead" });
    expect(await statusOf("otherType")).toMatchObject({ status: "dead" });
  });

  it("US-ACC-04 the requeued jobs are handed out by the job queue", async () => {
    const jobs = new JobsPostgres(owner);
    const claimed: string[] = [];
    for (let i = 0; i < 10; i++) {
      const job = await jobs.claim("requeue-merge-test-worker", new Date(), 60_000);
      if (!job) break;
      claimed.push(job.id);
    }
    expect(claimed).toEqual(expect.arrayContaining([id.newerSameKey, id.noKey]));
    expect(claimed).not.toContain(id.olderSameKey);
    expect(claimed).not.toContain(id.otherError);
  });
});
