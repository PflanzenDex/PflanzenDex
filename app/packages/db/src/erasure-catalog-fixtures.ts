import type { Pool } from "pg";
import { withAccount } from "./kernel/index.ts";

// Setup and checks of the erasure tests (US-ACC-04, US-BES-16, issue 3332) that read or write the tables of the catalog
// module. A test in the privacy module writes no SQL on those tables (AB-9), so they live here, like erasure-fixtures.ts.
// They take the superuser pool (`openFixturePool`) or the owner pool, as the caller needs.

async function count(admin: Pool, sql: string, params: unknown[]): Promise<number> {
  const r = await admin.query<{ n: number }>(sql, params);
  return r.rows[0]?.n ?? 0;
}

/** The review case of a species, read through the operator's account (the connection the running app uses). */
export async function reviewCaseOf(
  owner: Pool,
  operator: string,
  species: string,
): Promise<string | undefined> {
  const r = await withAccount(owner, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [species]),
  );
  return r.rows[0]?.id;
}

export async function provenanceOf(admin: Pool, species: string, field: string) {
  return (
    await admin.query<{
      version: number;
      value: string;
      citation: string | null;
      set_by: string | null;
    }>(
      "select version, value, citation, set_by from catalog_field_provenance where species_id = $1 and field = $2 order by version",
      [species, field],
    )
  ).rows;
}

export async function deleteSpecies(admin: Pool, species: string) {
  await admin.query("delete from species where id = $1", [species]);
}

/** Corrections that still exist for one keeper. */
export const correctionsOfAccount = (admin: Pool, account: string) =>
  count(admin, "select count(*)::int as n from catalog_correction where account_id = $1", [
    account,
  ]);

/** Corrections that still exist with one of these ids. */
export const correctionsWithIds = (admin: Pool, ids: string[]) =>
  count(admin, "select count(*)::int as n from catalog_correction where id = any($1)", [ids]);

/** Votes of one keeper, and votes on the given corrections. */
export const votesOf = (admin: Pool, account: string, correctionIds: string[]) =>
  count(
    admin,
    `select count(*)::int as n from catalog_correction_vote where account_id = $1 or correction_id = any($2)`,
    [account, correctionIds],
  );

/** 1 when the correction still exists with the status open, else 0. */
export const openCorrectionCount = (admin: Pool, id: string) =>
  count(
    admin,
    "select count(*)::int as n from catalog_correction where id = $1 and status = 'open'",
    [id],
  );

/** The corrections of one keeper, with their status and reason (AB-9: the test reads no `catalog_correction` itself). */
export async function correctionsOf(admin: Pool, account: string) {
  return (
    await admin.query<{
      id: string;
      species_id: string;
      field: string;
      proposed_value: string;
      status: string;
      reason: string;
    }>(
      "select id, species_id, field, proposed_value, status, reason from catalog_correction where account_id = $1",
      [account],
    )
  ).rows;
}

/** The tables of the public schema in which one of the needles appears in a column; empty when none does. */
export async function needleHits(admin: Pool, needles: string[]): Promise<string[]> {
  const tables = await admin.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
  );
  const hits: string[] = [];
  for (const { table_name: t } of tables.rows)
    for (const needle of needles) {
      const n = await count(
        admin,
        `select count(*)::int as n from "${t.replaceAll('"', '""')}" x where strpos(x::text, $1) > 0`,
        [needle],
      );
      if (n > 0) hits.push(`${t}: ${needle}`);
    }
  return hits;
}

/** The decision columns of corrections, read by id: a decision must keep its status, reason and content. */
export async function correctionDecisions(admin: Pool, ids: string[]) {
  return (
    await admin.query<{
      id: string;
      status: string;
      proposed_value: string;
      reason: string;
      decision_reason: string | null;
      decided_by: string | null;
    }>(
      "select id, status, proposed_value, reason, decision_reason, decided_by from catalog_correction where id = any($1) order by id",
      [ids],
    )
  ).rows;
}

/**
 * The review cases of species, read by object id: status, reason and the deciding reviewer (`reviewer_id`, which the
 * application role cannot read, migration 0034; `reviewed_by` is cleared on every write).
 */
export async function reviewCasesOf(admin: Pool, species: string[]) {
  return (
    await admin.query<{
      object_id: string;
      status: string;
      reason: string | null;
      reviewer_id: string | null;
    }>(
      "select object_id, status, reason, reviewer_id from review_case where object_id = any($1) order by object_id",
      [species],
    )
  ).rows;
}

/** 1 when the account row exists, else 0. */
export const accountCount = (admin: Pool, account: string) =>
  count(admin, "select count(*)::int as n from account where id = $1", [account]);
