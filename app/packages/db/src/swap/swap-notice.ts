import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// US-SOZ-12 (issue 3000): the ports of the swap notice in `core` (`monitoring/swap/swap-notice.ts`), as PostgreSQL
// adapters. The roster runs for the worker as the owner role (`swap_notices_due()`, migration 0021); the giver's row and
// its outcome go through `withAccount`, so an account reads and settles its own giver rows only (P-04).

export type SwapNoticeOutcome =
  "delivered" | "in_app" | "failed" | "off" | "calm" | "paused" | "answered";

export interface GiverSwapRowDb {
  readonly status: "requested" | "accepted" | "handed_over" | "declined" | "canceled" | "withdrawn";
  readonly otherName: string | null;
  readonly speciesGerman: string | null;
  readonly speciesLatin: string | null;
  readonly type: "cutting" | "plant" | "offshoot";
  readonly notice: SwapNoticeOutcome | null;
}

export class SwapNoticeRosterPostgres {
  constructor(private readonly pool: Pool) {}

  async due(now: Date): Promise<{ userId: string; swapId: string }[]> {
    const r = await this.pool.query<{ userId: string; swapId: string }>(
      `select account_id as "userId", swap_id as "swapId" from swap_notices_due($1::timestamptz)`,
      [now.toISOString()],
    );
    return r.rows;
  }
}

export class SwapNoticePostgres {
  constructor(private readonly pool: Pool) {}

  /** The giver's own row of the request; `null` when the request is gone or the caller is not the giver. */
  async find(userId: string, swapId: string): Promise<GiverSwapRowDb | null> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<GiverSwapRowDb>(
        `select status, other_name as "otherName", species_german as "speciesGerman",
                species_latin as "speciesLatin", type, visible_notice as notice
           from swap
          where swap_id = $1 and role = 'giver'`,
        [swapId],
      ),
    );
    return r.rows[0] ?? null;
  }

  /** Records the outcome once: a row decided before is left as it is. */
  async settle(userId: string, swapId: string, notice: SwapNoticeOutcome): Promise<void> {
    await withAccount(this.pool, userId, (c) =>
      c.query(
        `update swap set visible_notice = $2
          where swap_id = $1 and role = 'giver' and visible_notice is null`,
        [swapId, notice],
      ),
    );
  }
}
