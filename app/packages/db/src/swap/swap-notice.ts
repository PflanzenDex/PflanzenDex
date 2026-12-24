import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// US-SOZ-12 (issue 3000): the ports of the swap notice in `core` (`monitoring/swap/swap-notice.ts`), as PostgreSQL
// adapters. The roster runs for the worker as the owner role (`swap_notices_due()`, migration 0021); the giver's due
// requests and their outcome go through `withAccount`, so an account reads and settles its own giver rows only (P-04).

export type SwapNoticeOutcome = "delivered" | "in_app" | "failed";

/** One due request of the giver, as `core` reads it (`DueSwapNotice`). */
export interface DueSwapNoticeDb {
  readonly swapId: string;
  /** The requester's account id (`swap.other_id`); `null` once that account is gone (the daily cap, US-SOZ-12). */
  readonly requesterId: string | null;
  readonly otherName: string | null;
  readonly speciesGerman: string | null;
  readonly speciesLatin: string | null;
  readonly type: "cutting" | "plant" | "offshoot";
  /** The notice of the request itself is still open (US-SOZ-12). */
  readonly newRequest: boolean;
  /** The instant of a change of the counter-offer that is not notified yet (US-SOZ-10, issue 2999); `null` = none. */
  readonly changedAt: string | null;
}

export class SwapNoticeRosterPostgres {
  constructor(private readonly pool: Pool) {}

  /** The accounts with at least one due request or changed counter-offer; the ids only (P-05). */
  async due(now: Date): Promise<string[]> {
    const r = await this.pool.query<{ userId: string }>(
      `select distinct account_id as "userId"
         from (select account_id from swap_notices_due($1::timestamptz)
               union all
               select account_id from swap_counter_notices_due($1::timestamptz)) due`,
      [now.toISOString()],
    );
    return r.rows.map((row) => row.userId);
  }
}

export class SwapNoticePostgres {
  constructor(private readonly pool: Pool) {}

  /**
   * The giver's requests of the account that are visible at `now` and still requested, with a notice open: the request
   * itself (`visible_notice` not decided) and/or a change of its counter-offer not notified yet (US-SOZ-10).
   */
  async due(userId: string, now: Date): Promise<DueSwapNoticeDb[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<DueSwapNoticeDb>(
        `select swap_id as "swapId", other_id as "requesterId", other_name as "otherName", species_german as "speciesGerman",
                species_latin as "speciesLatin", type,
                visible_notice is null as "newRequest",
                case when counter_changed_at is not null and counter_notice is null
                     then to_char(counter_changed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                end as "changedAt"
           from swap
          where role = 'giver' and status = 'requested'
            and visible_from <= $1::timestamptz
            and (visible_notice is null or (counter_changed_at is not null and counter_notice is null))
          order by visible_from, swap_id`,
        [now.toISOString()],
      ),
    );
    return r.rows;
  }

  /**
   * Records the outcome once: the new request of each due item with `newRequest`, and the change of each item with a
   * `changedAt` that is still the last change. A request decided before keeps its outcome; a change replaced by a later
   * one stays open for its own notice.
   */
  async settle(
    userId: string,
    due: readonly DueSwapNoticeDb[],
    notice: SwapNoticeOutcome,
  ): Promise<void> {
    const requests = due.filter((d) => d.newRequest).map((d) => d.swapId);
    const changes = due.filter((d) => d.changedAt !== null);
    await withAccount(this.pool, userId, async (c) => {
      if (requests.length > 0)
        await c.query(
          `update swap set visible_notice = $2
            where role = 'giver' and swap_id = any($1::uuid[]) and visible_notice is null`,
          [requests, notice],
        );
      for (const change of changes)
        await c.query(
          `update swap set counter_notice = $3
            where role = 'giver' and swap_id = $1 and counter_changed_at = $2::timestamptz
              and counter_notice is null`,
          [change.swapId, change.changedAt, notice],
        );
    });
  }
}
