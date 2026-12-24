import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { runHandover, type HandoverSession, type ReceiveRefusal } from "./handover.ts";
import { offeredNamesOf } from "./offered-names.ts";
import {
  SWAP_COLUMNS,
  type AnswerResult,
  type CounterResult,
  type FriendOfferRow,
  type RequestOutcome,
  type RequestResult,
  type SwapChange,
  type SwapCounter,
  type SwapRow,
  type UndoResult,
} from "./swap-rows.ts";

/**
 * Adapter for swaps and the offers of friends (US-SOZ-09, ADR 0012). Friends' offers come only through the function
 * `friend_offers()`, a request only through `request_swap_visible()`, which writes both sides in one transaction; the table
 * rows of a swap are read under the normal row rule, so each side sees exactly its own row (P-04, P-05).
 */
export class SwapsPostgres {
  constructor(private readonly pool: Pool) {}

  /** The open offers of the caller's confirmed friends whose specimen is shared; newest first, own offers never. */
  async friendOffers(userId: string): Promise<readonly FriendOfferRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<FriendOfferRow>(
        `select owner_id as "ownerId", owner_name as "ownerName", offer_id as "offerId", specimen_id as "specimenId",
                type, mode, wish, note,
                to_char(offered_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "offeredAt",
                share_photos as "photosShared"
           from friend_offers() order by offered_at desc, offer_id`,
      ),
    );
    return r.rows;
  }

  /**
   * Requests an offer of a friend; see `request_swap_visible()` for the outcomes. `visibleFrom` is the instant the giver
   * sees the request (US-TAU-03); `null` means now. Nothing is written unless `requested`.
   */
  async request(
    userId: string,
    offerId: string,
    counter: SwapCounter,
    visibleFrom: string | null = null,
  ): Promise<RequestResult> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: RequestOutcome; swapId: string | null }>(
        `select outcome, swap_id as "swapId" from request_swap_visible($1, $2, $3, $4::timestamptz)`,
        [offerId, counter.specimenId, counter.text, visibleFrom],
      ),
    );
    return r.rows[0] as RequestResult;
  }

  /**
   * Takes back the caller's open request on an offer while the giver cannot see it yet (US-TAU-02): `now` is the core's
   * clock, and `undo_swap_request()` refuses (`window_closed`) once the giver sees it. Nothing is written unless `undone`.
   */
  async undoRequest(userId: string, offerId: string, now: string): Promise<UndoResult> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: UndoResult }>(`select undo_swap_request($1, $2::timestamptz) as outcome`, [
        offerId,
        now,
      ]),
    );
    return r.rows[0]?.outcome ?? "not_found";
  }

  /**
   * Answers or changes a swap of the caller (see `answer_swap()`): the giver accepts, declines, proposes something else
   * or cancels an accepted swap, the requester withdraws. Both sides change together; nothing is written on a refusal.
   */
  async answer(userId: string, swapId: string, change: SwapChange): Promise<AnswerResult> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<AnswerResult>(`select outcome, status from answer_swap($1, $2, $3, $4)`, [
        swapId,
        change.action,
        change.reason,
        change.proposal,
      ]),
    );
    return r.rows[0] as AnswerResult;
  }

  /**
   * The requester changes the counter-offer of an open request (US-SOZ-10, issue 2999; see `change_swap_counter()`). Both
   * rows change together; nothing is written on a refusal or when the counter-offer stays as it is.
   */
  async changeCounter(
    userId: string,
    swapId: string,
    counter: SwapCounter,
  ): Promise<CounterResult> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<CounterResult>(`select outcome, changed from change_swap_counter($1, $2, $3)`, [
        swapId,
        counter.specimenId,
        counter.text,
      ]),
    );
    return r.rows[0] as CounterResult;
  }

  /** Cancels the open swaps of the caller whose friendship is gone (the hook after ending a friendship); the count. */
  async cancelOrphaned(userId: string): Promise<number> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ n: number }>("select cancel_orphaned_swaps() as n"),
    );
    return (r.rows[0] as { n: number }).n;
  }

  /**
   * The handover as one transaction as the caller (US-SOZ-11, ADR 0012): `work` runs the steps through the session and
   * decides whether to commit; a refused step rolls everything back and comes back as `{ refused }`.
   */
  handover<T>(
    userId: string,
    work: (session: HandoverSession) => Promise<{ readonly commit: boolean; readonly value: T }>,
  ): Promise<T | { readonly refused: ReceiveRefusal | "specimen_gone" }> {
    return runHandover(this.pool, userId, work);
  }

  /**
   * From whom the caller received each of the given specimens (US-SOZ-13): the stored name of the giver and the
   * handover instant. Only specimens received in a handed-over swap are in the answer; foreign ids are invisible.
   */
  async provenanceFor(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, { from: string | null; date: string }>> {
    if (specimenIds.length === 0) return new Map();
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ id: string; from: string | null; date: string }>(
        `select received_specimen_id as id, other_name as "from",
                to_char(handed_over_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as date
           from swap where role = 'recipient' and status = 'handed_over' and received_specimen_id = any($1)`,
        [specimenIds],
      ),
    );
    return new Map(r.rows.map((z) => [z.id, { from: z.from, date: z.date }]));
  }

  /** The name of the offered specimen by swap ID, on the caller's giver rows (P-05; read through the collection, AB-9). */
  offeredNames = (userId: string) => withAccount(this.pool, userId, offeredNamesOf);
  /** The caller's own side of every swap, newest first. */
  async list(userId: string): Promise<readonly SwapRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<SwapRow>(`select ${SWAP_COLUMNS} from swap order by requested_at desc, swap_id`),
    );
    return r.rows;
  }

  /** Whether the account has any swap row, whatever its status (as `list`, NFR-12). */
  async hasAny(userId: string): Promise<boolean> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ found: boolean }>("select exists(select 1 from swap) as found"),
    );
    return r.rows[0]?.found === true;
  }
}
