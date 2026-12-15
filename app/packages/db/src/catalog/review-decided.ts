import type { Pool } from "pg";
import type { DecidedRow } from "@pflanzendex/core";
import { withAccount } from "../kernel/index.ts";

/**
 * "Entschieden" (US-BES-10, Q-160): the decided species cases, newest decision first, read as the caller's account under
 * the row rules (reviewers read the queue through `reviewer_reads`; a keeper reads only its own cases). Only the
 * whitelisted columns are selected (P-05): the proposal's other values never leave the row.
 */
export const listDecidedCases = (
  pool: Pool,
  userId: string,
  limit: number,
): Promise<readonly DecidedRow[]> =>
  withAccount(pool, userId, async (c) => {
    const r = await c.query<DecidedRow>(
      `select rc.id, rc.status, rc.reason,
              to_char(rc.reviewed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "decidedAt",
              coalesce(rc.latin_name, s.latin_name) as "latinName",
              coalesce(rc.merged_into_latin_name, t.latin_name) as "mergedIntoLatinName"
         from review_case rc
         left join species s on s.id = rc.object_id
         left join species t on t.id = rc.merged_into
        where rc.object_kind = 'species' and rc.status in ('reviewed', 'rejected', 'merged')
        order by rc.reviewed_at desc, rc.id desc
        limit $1`,
      [limit],
    );
    return r.rows;
  });
