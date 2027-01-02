import { randomUUID } from "node:crypto";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  accountCount,
  caseStatus,
  insertJob,
  jobStatus,
  mergeTargetPorts,
  speciesCount,
} from "../../erasure-merge-target-fixtures.ts";
import type { MergeTargetPorts } from "../../erasure-merge-target-fixtures.ts";
import {
  approvedSpecies,
  eraseDueAccount,
  proposeSpecies,
  standInForCitations,
  standInForEntryMerges,
  standInForTradeNameMove,
} from "../../erasure-merge-target-setup.ts";
import type { Proposal } from "../../erasure-merge-target-setup.ts";
import { assignRole, createAccountWithName } from "../../fixtures.ts";
import { JobsPostgres } from "../../jobs/jobs.ts";
import type { JobRow } from "../../jobs/jobs.ts";
import { createFileDatabase, migrate, MIGRATIONS_DIRECTORY, openPool } from "../../kernel/index.ts";

// US-ACC-04 (assumption, issue 3369): migration 0041 must apply to a database that holds the state the erasure failed on: a
// keeper's own proposal merged into another species, and the account deletion dead on the foreign key of that merge. The
// dead job stores the failure text the erasure really raised before 0041 (taken from that failed erasure, not typed in).
// After the migration the job is queued again, running it erases the account, and the merge target and the other rows stay.
const BEFORE = "0041";
const MIGRATION = "0041_catalog_own_merged_erasure.sql";
const TYPE = "privacy.delete_account";
const OTHER_ERROR = "Keycloak is down";

let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let ports: MergeTargetPorts;
const madeDirs: string[] = [];
const [keeperA, keeperB, keeperD, operator, openKey] = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const run = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
const NOW = new Date();
const JOB = {
  ownFailed: randomUUID(),
  otherError: randomUUID(),
  openKeyDead: randomUUID(),
  openKeyQueued: randomUUID(),
};
let target: Proposal;
let proposal: Proposal;
let applied: string[] = [];
let failure: string | null = null;

const statusOf = (id: string) => jobStatus(admin, id);

beforeAll(async () => {
  created = await createFileDatabase("acc3369mig");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  admin.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "acc3369mig-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < BEFORE))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(owner, { directory: dir });
  ports = mergeTargetPorts(owner);
  for (const id of [keeperA, keeperB, keeperD, operator])
    await createAccountWithName(owner, id, `Account ${run} ${id.slice(0, 4)}`);
  await assignRole(owner, operator, "operator");

  // The state: B's proposal is merged into A's approved species; the operator does not take anything back.
  const endStandIn = await standInForEntryMerges(admin);
  const endCitations = await standInForCitations(admin);
  const endMove = await standInForTradeNameMove(admin);
  target = await approvedSpecies({ ports, admin, operator }, keeperA, `Accmig ziel${run}a`);
  proposal = await proposeSpecies(ports, admin, keeperB, `Accmig dublette${run}b`);
  const merged = await ports.reviews.merge(operator, proposal.caseId, target.speciesId);
  if (merged === null || typeof merged === "string") throw new Error(String(merged));
  await endStandIn();
  await endCitations();
  await endMove();

  // The erasure as it ran before 0041: the foreign key refuses it. Its message is what the failed job stores.
  failure = await eraseDueAccount(ports, admin, keeperB, NOW).then(
    () => null,
    (e: Error) => e.message,
  );
  expect(failure).toBe(
    'update or delete on table "review_case" violates RESTRICT setting of foreign key constraint "species_object_kind_id_fkey" on table "species"',
  );

  // The dead jobs of the account deletion, as the job runner leaves them after the failure.
  await insertJob(admin, {
    id: JOB.ownFailed,
    type: TYPE,
    dedupeKey: `${keeperB}:dead`,
    payload: { accountId: keeperB },
    status: "dead",
    lastError: failure,
    createdDaysAgo: 2,
    finishedDaysAgo: 1,
  });
  await insertJob(admin, {
    id: JOB.otherError,
    type: TYPE,
    dedupeKey: `${keeperD}:other`,
    payload: { accountId: keeperD },
    status: "dead",
    lastError: OTHER_ERROR,
    createdDaysAgo: 2,
    finishedDaysAgo: 1,
  });
  // A key with an open job: its dead job must not be requeued next to the open one.
  await insertJob(admin, {
    id: JOB.openKeyDead,
    type: TYPE,
    dedupeKey: `${openKey}:open`,
    payload: { accountId: openKey },
    status: "dead",
    lastError: failure,
    createdDaysAgo: 3,
    finishedDaysAgo: 2,
  });
  await insertJob(admin, {
    id: JOB.openKeyQueued,
    type: TYPE,
    dedupeKey: `${openKey}:open`,
    payload: { accountId: openKey },
    status: "queued",
    lastError: null,
    createdDaysAgo: 0,
    finishedDaysAgo: null,
  });

  applied = await migrate(owner);
}, 120_000);

afterAll(async () => {
  await Promise.all([owner?.end(), admin?.end()]);
  await created?.drop();
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
});

describe("US-ACC-04 migration 0041 on a database that holds the failed erasure of an own merged proposal (issue 3369)", () => {
  it("US-ACC-04 migration 0041 is applied by the owner role on the state the erasure failed on", () => {
    expect(applied).toContain(MIGRATION);
    expect(applied.filter((name) => name === MIGRATION)).toEqual([MIGRATION]);
  });

  it("US-ACC-04 the dead account deletion of the keeper's own merged proposal is queued again, from zero attempts", async () => {
    expect(await statusOf(JOB.ownFailed)).toMatchObject({
      status: "queued",
      attempts: 0,
      finished_at: null,
    });
  });

  it("US-ACC-04 running the requeued job erases the account; the merge target and the other keepers' rows stay", async () => {
    const jobs = new JobsPostgres(owner);
    let job: JobRow | null = null;
    for (let i = 0; i < 10 && job === null; i++) {
      const claimed = await jobs.claim("own-merged-migration-worker", new Date(), 60_000);
      if (claimed === null) break;
      if (claimed.id === JOB.ownFailed) job = claimed;
    }
    expect(job?.payload).toEqual({ accountId: keeperB });

    expect(await ports.deletions.erase(keeperB, new Date())).toEqual({ subject: null });

    expect(await speciesCount(admin, proposal.speciesId)).toBe(0);
    expect(await accountCount(admin, keeperB)).toBe(0);
    expect(await caseStatus(admin, proposal.caseId)).toBeUndefined();
    expect(await speciesCount(admin, target.speciesId)).toBe(1);
    expect(await caseStatus(admin, target.caseId)).toBe("reviewed");
  });

  it("US-ACC-04 the dead account deletions with another error, and the one whose key has an open job, stay dead", async () => {
    expect(await statusOf(JOB.otherError)).toMatchObject({ status: "dead" });
    expect(await statusOf(JOB.openKeyDead)).toMatchObject({ status: "dead" });
  });

  it("US-ACC-04 a second migration run applies nothing", async () => {
    expect(await migrate(owner)).toEqual([]);
  });
});
