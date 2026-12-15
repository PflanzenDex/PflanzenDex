import {
  DECISION_STATUS_REJECTED,
  DECISION_STATUS_REVIEWED,
  type DecidedRow,
  type ReviewCase,
  type ReviewStatus,
  type Role,
} from "../types";

const isDecided = (s: ReviewStatus): s is DecidedRow["status"] =>
  s === DECISION_STATUS_REVIEWED || s === DECISION_STATUS_REJECTED || s === "merged";

/**
 * "Entschieden" of the in-memory review fake (US-BES-10, Q-160): the decided cases, newest first. The fake keeps no
 * decision clock, so the creation time stands in for the decision date (ordering: db tests). Kept apart from
 * `test-helpers.ts`, which stays under the line limit.
 */
export function decidedFake(
  rows: readonly ReviewCase[],
  roles: readonly Role[],
  limit: number,
): readonly DecidedRow[] {
  if (roles.length === 0) return [];
  return rows
    .flatMap((z) =>
      isDecided(z.status)
        ? [
            {
              id: z.id,
              status: z.status,
              reason: z.reason,
              decidedAt: z.createdAt,
              latinName: null,
              mergedIntoLatinName: null,
            },
          ]
        : [],
    )
    .reverse()
    .slice(0, limit);
}
