import type { Pool } from "pg";
import type { ReviewCase, TakeBackOutcome } from "@pflanzendex/core";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS } from "./review-columns.ts";

/** The refusal of `take_back_approval` when the case has no creator any more (its account is erased, SQLSTATE PF001). */
function isCreatorMissing(e: unknown): boolean {
  return (e as { code?: unknown }).code === "PF001";
}

/**
 * Takes an approval back in one call (US-BES-10, Q-165). The function checks the operator role, locks the species, counts
 * the other keepers' references of that species (the owner's scoped policies, migrations 0011 and 0012) and the approved
 * cultivar entries linked to it (US-VAR-03, migration 0048) and, when there are none, sets the case to `proposal` and
 * logs the decision. Otherwise it changes nothing and reports the counts; other keepers' references are named first.
 * `null`: no such case. `"creator_missing"`: the case has no creator (erased account), nothing changes.
 */
export async function takeBackApproval(
  pool: Pool,
  userId: string,
  id: string,
  reason: string,
): Promise<TakeBackOutcome> {
  try {
    return await takeBackInTransaction(pool, userId, id, reason);
  } catch (e) {
    if (isCreatorMissing(e)) return "creator_missing";
    throw e;
  }
}

interface Answer {
  readonly takenBack: boolean;
  readonly specimens: string;
  readonly careProfiles: string;
  readonly cultivars: string;
}

/** Why the function changed nothing: the references of other keepers, else the linked cultivar entries. */
function refusalOf(row: Answer): TakeBackOutcome {
  const inUse = { specimens: Number(row.specimens), careProfiles: Number(row.careProfiles) };
  const linked = Number(row.cultivars);
  if (inUse.specimens + inUse.careProfiles === 0 && linked > 0) return { linkedCultivars: linked };
  return { inUse };
}

async function takeBackInTransaction(
  pool: Pool,
  userId: string,
  id: string,
  reason: string,
): Promise<TakeBackOutcome> {
  return withAccount(pool, userId, async (c) => {
    const r = await c.query<Answer>(
      `select taken_back as "takenBack", specimens, care_profiles as "careProfiles", cultivars
         from take_back_approval($1, $2)`,
      [id, reason],
    );
    const row = r.rows[0];
    if (!row) return null;
    if (!row.takenBack) return refusalOf(row);
    // The function set the case in this transaction, so the row is there (no branch for a missing one).
    const fresh = await c.query<ReviewCase>(`select ${COLUMNS} from review_case where id = $1`, [
      id,
    ]);
    return fresh.rows[0] as ReviewCase;
  });
}
