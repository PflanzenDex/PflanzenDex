import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// US-SOZ-12 (issue 3000): the ports of the swap notice in `core` (`monitoring/swap/swap-notice.ts`), as PostgreSQL
// adapters. The roster runs for the worker as the owner role (`swap_notices_due()`, migration 0021); the giver's due
// requests and their outcome go through `withAccount`, so an account reads and settles its own giver rows only (P-04).

export type SwapNoticeOutcome = "delivered" | "in_app" | "failed";

/** One due request of the giver, as `core` reads it (`DueSwapNotice`). */
export interface DueSwapNoticeDb {
  readonly swapId: string;
  readonly otherName: string | null;
  readonly speciesGerman: string | null;
  readonly speciesLatin: string | null;
  readonly type: "cutting" | "plant" | "offshoot";
}

export class SwapNoticeRosterPostgres {
  constructor(private readonly pool: Pool) {}

  /** The accounts with at least one due request; the ids only (P-05). */
  async due(now: Date): Promise<string[]> {
    const r = await this.pool.query<{ userId: string }>(
      `select distinct account_id as "userId" from swap_notices_due($1::timestamptz)`,
      [now.toISOString()],
    );
    return r.rows.map((row) => row.userId);
  }
}

export class SwapNoticePostgres {
  constructor(private readonly pool: Pool) {}

  /** The giver's requests of the account that are visible at `now`, still requested and not decided. */
  async due(userId: string, now: Date): Promise<DueSwapNoticeDb[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<DueSwapNoticeDb>(
        `select swap_id as "swapId", other_name as "otherName", species_german as "speciesGerman",
                species_latin as "speciesLatin", type
           from swap
          where role = 'giver' and status = 'requested'
            and visible_from <= $1::timestamptz and visible_notice is null
          order by visible_from, swap_id`,
        [now.toISOString()],
      ),
    );
    return r.rows;
  }

  /** Records the outcome once on the given requests: a request decided before keeps its outcome. */
  async settle(
    userId: string,
    swapIds: readonly string[],
    notice: SwapNoticeOutcome,
  ): Promise<void> {
    await withAccount(this.pool, userId, (c) =>
      c.query(
        `update swap set visible_notice = $2
          where role = 'giver' and swap_id = any($1::uuid[]) and visible_notice is null`,
        [[...swapIds], notice],
      ),
    );
  }
}
