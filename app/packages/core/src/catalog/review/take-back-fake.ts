import type { ApprovalUse, ReviewCase, ReviewDecision, TakeBackOutcome } from "../types";

/**
 * The take-back of the in-memory review fake (US-BES-10, Q-165). The database adapter does the same in one
 * transaction (`take_back_approval` in `db`). Kept apart from `test-helpers.ts`, which stays under the line limit.
 */
export function takeBackFake(
  store: {
    rows: ReviewCase[];
    usage: Record<string, ApprovalUse>;
    decisions: ReviewDecision[];
    linkedCultivars: (speciesId: string) => number;
  },
  userId: string,
  id: string,
  reason: string,
): TakeBackOutcome {
  const i = store.rows.findIndex((z) => z.id === id);
  const alt = store.rows[i];
  if (!alt) return null;
  const linked = store.linkedCultivars(alt.objectId);
  if (linked > 0) return { linkedCultivars: linked };
  const use = store.usage[alt.objectId];
  if (use && use.specimens + use.careProfiles > 0) return { inUse: use };
  const fresh: ReviewCase = { ...alt, status: "proposal", reason };
  store.rows[i] = fresh;
  store.decisions.push({
    caseId: id,
    decision: "approval_taken_back",
    reason,
    accountId: userId,
    decidedAt: "2026-12-15T08:00:00Z",
  });
  return fresh;
}
