import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// US-SOZ-12 (issue 3015): the day log of the swap notice cap (core `monitoring/swap/swap-notice-cap.ts`). One row per giver
// and requester keeps the local day of the last push. Every call runs as the giver's account, so the giver reads and
// writes its own rows only (P-04).

export class SwapPushDaysPostgres {
  constructor(private readonly pool: Pool) {}

  /** The requesters pushed on `day` (YYYY-MM-DD in the giver's time zone, NFR-08). */
  async pushedTo(userId: string, day: string): Promise<string[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ otherId: string }>(
        `select other_id as "otherId" from swap_notice_push where pushed_on = $1::date`,
        [day],
      ),
    );
    return r.rows.map((row) => row.otherId);
  }

  /** Records the push of `day` to each requester; a requester recorded before gets the new day. */
  async recordPush(userId: string, requesterIds: readonly string[], day: string): Promise<void> {
    const unique = [...new Set(requesterIds)];
    if (unique.length === 0) return;
    await withAccount(this.pool, userId, (c) =>
      c.query(
        `insert into swap_notice_push (account_id, other_id, pushed_on)
         select $1::uuid, requester, $2::date from unnest($3::uuid[]) as requester
         on conflict (account_id, other_id) do update set pushed_on = excluded.pushed_on`,
        [userId, day, unique],
      ),
    );
  }
}
