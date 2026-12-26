import type { Pool } from "pg";
import type { ApprovalUse, ReviewCase } from "@pflanzendex/core";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS } from "./review-columns.ts";

/** The refusal of `take_back_approval` when the case has no creator any more (its account is erased, SQLSTATE PF001). */
function isCreatorMissing(e: unknown): boolean {
  return (e as { code?: unknown }).code === "PF001";
}

/**
 * Takes an approval back in one call (US-BES-10, Q-165). The function checks the operator role, locks the species, counts
 * the other keepers' references of that species (the owner's scoped policies, migrations 0011 and 0012) and, when there are none,
 * sets the case to `proposal` and logs the decision. With references it changes nothing and reports the counts. `null`:
 * no such case. `"creator_missing"`: the case has no creator (erased account), nothing changes.
 */
export async function takeBackApproval(
  pool: Pool,
  userId: string,
  id: string,
  reason: string,
): Promise<ReviewCase | { inUse: ApprovalUse } | "creator_missing" | null> {
  try {
    return await takeBackInTransaction(pool, userId, id, reason);
  } catch (e) {
    if (isCreatorMissing(e)) return "creator_missing";
    throw e;
  }
}

async function takeBackInTransaction(
  pool: Pool,
  userId: string,
  id: string,
  reason: string,
): Promise<ReviewCase | { inUse: ApprovalUse } | null> {
  return withAccount(pool, userId, async (c) => {
    const r = await c.query<{ takenBack: boolean; specimens: string; careProfiles: string }>(
      `select taken_back as "takenBack", specimens, care_profiles as "careProfiles"
         from take_back_approval($1, $2)`,
      [id, reason],
    );
    const row = r.rows[0];
    if (!row) return null;
    if (!row.takenBack) {
      return {
        inUse: { specimens: Number(row.specimens), careProfiles: Number(row.careProfiles) },
      };
    }
    // The function set the case in this transaction, so the row is there (no branch for a missing one).
    const fresh = await c.query<ReviewCase>(`select ${COLUMNS} from review_case where id = $1`, [
      id,
    ]);
    return fresh.rows[0] as ReviewCase;
  });
}
