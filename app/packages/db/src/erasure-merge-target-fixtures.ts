import type { Pool } from "pg";
import { ReviewPostgres, SpeciesPostgres } from "./catalog/index.ts";
import {
  CareProfilePostgres,
  COLLECTION_REPOINTERS,
  SpecimenPostgres,
} from "./collection/index.ts";
import { withAccount } from "./kernel/index.ts";
import { AccountDeletionPostgres } from "./privacy/index.ts";

// Setup and checks of the erasure test after a take-back (US-ACC-04, issue 3352) that read or write the tables of the
// catalog and collection modules. A test in the privacy module writes no SQL on those tables (AB-9), so they live here,
// like erasure-catalog-fixtures.ts. The adapters are the module ports; the collection repointers wire the merge.

export interface MergeTargetPorts {
  readonly species: SpeciesPostgres;
  readonly reviews: ReviewPostgres;
  readonly specimens: SpecimenPostgres;
  readonly profiles: CareProfilePostgres;
  readonly deletions: AccountDeletionPostgres;
}

export function mergeTargetPorts(owner: Pool): MergeTargetPorts {
  return {
    species: new SpeciesPostgres(owner),
    reviews: new ReviewPostgres(owner, COLLECTION_REPOINTERS),
    specimens: new SpecimenPostgres(owner),
    profiles: new CareProfilePostgres(owner),
    deletions: new AccountDeletionPostgres(owner),
  };
}

async function scalar(admin: Pool, sql: string, params: unknown[]): Promise<number> {
  const r = await admin.query<{ n: number }>(sql, params);
  return r.rows[0]?.n ?? -1;
}

/** The review case of a species, read as the superuser pool. */
export async function caseIdOf(admin: Pool, objectId: string): Promise<string> {
  const r = await admin.query<{ id: string }>("select id from review_case where object_id = $1", [
    objectId,
  ]);
  if (!r.rows[0]) throw new Error("no review case");
  return r.rows[0].id;
}

export async function caseRow(admin: Pool, caseId: string) {
  const r = await admin.query<{ status: string; merged_into: string | null; name: string | null }>(
    "select status, merged_into, merged_into_latin_name as name from review_case where id = $1",
    [caseId],
  );
  return r.rows[0];
}

export async function caseStatus(admin: Pool, caseId: string): Promise<string | undefined> {
  const r = await admin.query<{ status: string }>("select status from review_case where id = $1", [
    caseId,
  ]);
  return r.rows[0]?.status;
}

export async function caseMergedInto(
  admin: Pool,
  caseId: string,
): Promise<string | null | undefined> {
  const r = await admin.query<{ merged_into: string | null }>(
    "select merged_into from review_case where id = $1",
    [caseId],
  );
  return r.rows[0]?.merged_into;
}

export const speciesCount = (admin: Pool, speciesId: string) =>
  scalar(admin, "select count(*)::int as n from species where id = $1", [speciesId]);

export const accountCount = (admin: Pool, accountId: string) =>
  scalar(admin, "select count(*)::int as n from account where id = $1", [accountId]);

export const specimenCount = (admin: Pool, accountId: string) =>
  scalar(admin, "select count(*)::int as n from specimen where account_id = $1", [accountId]);

/** The care profile a keeper holds of a species, withdrawn before the take-back (take_back_approval counts it). */
export async function dropCareProfile(
  admin: Pool,
  accountId: string,
  speciesId: string,
): Promise<void> {
  await admin.query("delete from care_profile where account_id = $1 and species_id = $2", [
    accountId,
    speciesId,
  ]);
}

/** The keeper's deletion deadline has passed (the job's order: erase). */
export async function makeErasureDue(admin: Pool, accountId: string): Promise<void> {
  await admin.query(
    `update account_deletion set requested_at = now() - interval '8 days', due_at = now() - interval '1 day'
      where account_id = $1`,
    [accountId],
  );
}

/** The parent species a cultivar entry names, as the seed path wrote it (null after the erasure). */
export async function cultivarParent(
  admin: Pool,
  latinName: string,
): Promise<string | null | undefined> {
  const r = await admin.query<{ parent: string | null }>(
    "select parent_species_id as parent from species where latin_name = $1",
    [latinName],
  );
  return r.rows[0]?.parent;
}

export async function cultivarRows(admin: Pool, latinName: string) {
  const r = await admin.query<{ latin: string; parent: string | null }>(
    "select latin_name as latin, parent_species_id as parent from species where latin_name = $1",
    [latinName],
  );
  return r.rows;
}

/** A catalog entry that is not approved (any more): a state that no operation produces for a linked cultivar. */
export async function unapproveSpecies(admin: Pool, latinName: string): Promise<void> {
  await admin.query("update species set review_status = 'ai_unreviewed' where latin_name = $1", [
    latinName,
  ]);
}

/** The application role clears the target of a merged case: the guard refuses it. */
export function clearMergedTarget(owner: Pool, operator: string, caseId: string) {
  return withAccount(owner, operator, (c) =>
    c.query("update review_case set merged_into = null where id = $1", [caseId]),
  );
}

/** The application role merges a case without a target: the merge check refuses it. */
export function mergeWithoutTarget(owner: Pool, operator: string, caseId: string) {
  return withAccount(owner, operator, (c) =>
    c.query("update review_case set status = 'merged' where id = $1", [caseId]),
  );
}

/** A row of the job queue as the job runner leaves it: a dead or queued job, its failure text and its age in days. */
export interface JobSeed {
  readonly id: string;
  readonly type: string;
  readonly dedupeKey: string | null;
  readonly payload: { readonly [key: string]: unknown };
  readonly status: "dead" | "queued";
  readonly lastError: string | null;
  readonly createdDaysAgo: number;
  readonly finishedDaysAgo: number | null;
}

/** Inserts a job row (the queue table belongs to the jobs module, so its SQL sits in this fixture, not in a module). */
export async function insertJob(admin: Pool, job: JobSeed): Promise<void> {
  await admin.query(
    `insert into job (id, type, dedupe_key, payload, status, attempts, max_attempts, last_error, created_at, finished_at)
     values ($1, $2, $3, $4::jsonb, $5, $6, 5, $7,
             now() - make_interval(days => $8::int),
             case when $9::int is null then null else now() - make_interval(days => $9::int) end)`,
    [
      job.id,
      job.type,
      job.dedupeKey,
      JSON.stringify(job.payload),
      job.status,
      job.status === "queued" ? 0 : 5,
      job.lastError,
      job.createdDaysAgo,
      job.finishedDaysAgo,
    ],
  );
}

/** The status, attempts and finish time of a job row. */
export async function jobStatus(admin: Pool, id: string) {
  return (
    await admin.query<{ status: string; attempts: number; finished_at: Date | null }>(
      "select status, attempts, finished_at from job where id = $1",
      [id],
    )
  ).rows[0];
}
