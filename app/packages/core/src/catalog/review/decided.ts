import { appError, failed, ok, type Result } from "../../kernel";
import type { DecidedRow, ReviewStore } from "../types";

/** The decisions of "Entschieden" (Q-160): approved, rejected and merged proposals. */
export type DecidedDecision = "approved" | "rejected" | "merged";

/**
 * One row of "Entschieden". Privacy (P-05, Q-160 assumption): a rejected or merged case of a keeper shows to
 * reviewers only its Latin name, the decision, the date and the reason. No other value of the proposal is in this list.
 */
export interface DecidedEntry {
  readonly id: string;
  readonly decision: DecidedDecision;
  /** ISO timestamp (UTC) of the decision. */
  readonly decidedAt: string;
  readonly latinName: string | null;
  /**
   * `known` when the Latin name is there; `not_kept` when the case has none (US-BES-10 Q-160: the name is kept on the case
   * at the decision, migration 0010; a case decided before that and without a name in the catalog says so, P-08, P-10).
   */
  readonly latinNameState: "known" | "not_kept";
  readonly reason: string | null;
  /** Latin name of the merge target; `null` unless the decision is a merge. */
  readonly mergedInto: string | null;
}

export interface DecidedList {
  readonly entries: readonly DecidedEntry[];
  /** More decided cases exist than the list shows (P-10: the list says so instead of cutting silently). */
  readonly more: boolean;
}

/** Rows "Entschieden" shows at once; the adapter reads one more to know whether more exist. */
export const DECIDED_LIMIT = 50;

const DECISION: Record<DecidedRow["status"], DecidedDecision> = {
  reviewed: "approved",
  rejected: "rejected",
  merged: "merged",
};

const toEntry = (row: DecidedRow): DecidedEntry => ({
  id: row.id,
  decision: DECISION[row.status],
  decidedAt: row.decidedAt,
  latinName: row.latinName,
  latinNameState: row.latinName === null ? "not_kept" : "known",
  reason: row.reason,
  mergedInto: row.status === "merged" ? row.mergedIntoLatinName : null,
});

/**
 * "Entschieden" (US-BES-10, Q-160): every decided species case, newest decision first. Reviewers only (P-04): a keeper
 * gets access.denied. A read, so a plain function, not an operation.
 */
export async function catalogDecided(
  store: ReviewStore,
  userId: string | null,
): Promise<Result<DecidedList>> {
  if (userId === null) return failed(appError("access.not_signed_in"));
  if ((await store.roles(userId)).length === 0) return failed(appError("access.denied"));
  const rows = await store.listDecided(userId, DECIDED_LIMIT + 1);
  return ok({
    entries: rows.slice(0, DECIDED_LIMIT).map(toEntry),
    more: rows.length > DECIDED_LIMIT,
  });
}
