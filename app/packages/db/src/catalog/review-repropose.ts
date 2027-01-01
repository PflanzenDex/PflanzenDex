import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMN, FIELDS } from "./species/species-read.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { Reproposal, SpeciesValues } from "@pflanzendex/core";

/** One `proposed_again` row as the database returns it: the reason and the snapshot of the species as it was. */
interface HistoryRow {
  caseId: string;
  reason: string;
  decidedAt: string;
  snapshot: {
    species: Record<string, unknown>;
    names: { field: string; display: string }[];
  };
}

/**
 * The values of a snapshot as `SpeciesValues`: the value columns, and the synonyms from the names (field `synonym`).
 * The snapshot is JSON that `catalog_repropose` wrote from these same columns, so the conversion goes through `unknown`.
 */
function valuesOf(s: HistoryRow["snapshot"]): SpeciesValues {
  const values = Object.fromEntries(FIELDS.map((f) => [f, s.species[COLUMN[f]] ?? null]));
  const synonyms = s.names.filter((n) => n.field === "synonym").map((n) => n.display);
  return { ...values, synonyms } as unknown as SpeciesValues;
}

/**
 * The earlier rejected values of the given cases, oldest first (US-BES-10, Q-166). Read as the caller's account under the
 * row rules: the creator reads its own cases, reviewers read the queue (`reviewer_reads`). Only the whitelisted columns
 * are selected (P-05): the decider is never read.
 */
export async function reproposalsOf(
  pool: Pool,
  userId: string,
  caseIds: readonly string[],
): Promise<readonly Reproposal[]> {
  if (caseIds.length === 0) return [];
  const r = await withAccount(pool, userId, (c) =>
    c.query<HistoryRow>(
      `select d.case_id as "caseId", d.reason,
              to_char(d.decided_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "decidedAt",
              d.snapshot
         from review_decision d
        where d.decision = 'proposed_again' and d.case_id = any($1::uuid[])
        order by d.decided_at, d.id`,
      [caseIds],
    ),
  );
  return r.rows.map((row) => ({
    caseId: row.caseId,
    reason: row.reason,
    decidedAt: row.decidedAt,
    previous: valuesOf(row.snapshot),
    // The trade names the entry held before this repropose (US-VAR-01, issue 3484); older snapshots hold them too.
    previousTradeNames: row.snapshot.names.filter((n) => n.field === "trade").map((n) => n.display),
  }));
}
