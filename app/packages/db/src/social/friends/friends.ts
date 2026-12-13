import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";

// Same shapes as the interface FriendStore in `core` (structurally equal; `db` does not import `core`).
export interface FriendRequestRow {
  readonly id: string;
  readonly otherName: string | null;
  readonly direction: "sent" | "received";
  readonly status: "requested" | "declined";
  readonly requestedAt: string;
}
export interface FriendRow {
  readonly id: string;
  readonly name: string | null;
  readonly since: string;
  /** Stays on the server (P-05). */
  readonly accountId: string;
}
export type AnswerOutcome = "accepted" | "declined" | "not_found" | "not_open";
export type WithdrawOutcome = "withdrawn" | "not_found" | "not_open";
type Outcome =
  "requested" | "unknown_code" | "code_used" | "code_expired" | "own_code" | "already_linked";
export type RedeemResult =
  | { readonly outcome: "requested"; readonly request: FriendRequestRow }
  | { readonly outcome: Exclude<Outcome, "requested"> };

/** UTC instants as ISO strings, independent of the session time zone of the connection. */
const INSTANT = (column: string) =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * Adapter for friendships (US-SOZ-01). Every call runs as the account of the caller (P-04): the friend codes are
 * reached only through two functions, the friendship rows through the normal row rule (each account sees its own side).
 */
export class FriendsPostgres {
  constructor(private readonly pool: Pool) {}

  async createCode(userId: string, v: { code: string; expiresAt: string }) {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ id: string; expiresAt: string }>(
        `select id, ${INSTANT("expires_at")} as "expiresAt" from create_friend_code($1, $2)`,
        [v.code, v.expiresAt],
      ),
    );
    return r.rows[0] as { id: string; expiresAt: string };
  }

  async requestWithCode(userId: string, code: string): Promise<RedeemResult> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{
        outcome: Outcome;
        id: string | null;
        otherName: string | null;
        requestedAt: string | null;
      }>(
        `select outcome, request_id as id, other_name as "otherName", ${INSTANT("requested_at")} as "requestedAt"
           from request_friendship($1)`,
        [code],
      ),
    );
    // The function always returns exactly one row.
    const row = r.rows[0] as NonNullable<(typeof r.rows)[number]>;
    if (row.outcome !== "requested") return { outcome: row.outcome };
    return {
      outcome: "requested",
      request: {
        id: row.id as string,
        otherName: row.otherName,
        direction: "sent",
        status: "requested",
        requestedAt: row.requestedAt as string,
      },
    };
  }

  async openRequests(userId: string): Promise<readonly FriendRequestRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<FriendRequestRow>(
        `select id, other_name as "otherName", direction, status, ${INSTANT("requested_at")} as "requestedAt"
           from friendship where status = 'requested' or (status = 'declined' and direction = 'sent')
          order by requested_at desc, id`,
      ),
    );
    return r.rows;
  }

  /**
   * Whether the account has a friend or an open request: the rows of `friends` and `openRequests` together, answered
   * by one `exists` (NFR-12). Ended friendships and declined requests the account received do not count.
   */
  async hasFriendsOrRequests(userId: string): Promise<boolean> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ found: boolean }>(
        `select exists(
           select 1 from friendship
            where status = 'confirmed' or status = 'requested' or (status = 'declined' and direction = 'sent')
         ) as found`,
      ),
    );
    return r.rows[0]?.found === true;
  }

  async answer(userId: string, requestId: string, accept: boolean): Promise<AnswerOutcome> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: AnswerOutcome }>("select outcome from answer_friendship($1, $2)", [
        requestId,
        accept,
      ]),
    );
    return (r.rows[0] as { outcome: AnswerOutcome }).outcome;
  }

  /**
   * Withdraws an open request the account sent, on both sides in one transaction (US-SOZ-02 SR-1). Only the sender's
   * request is open to it: an answered request is `not_open`, an unknown, foreign or received one is `not_found`.
   */
  async withdraw(userId: string, requestId: string): Promise<WithdrawOutcome> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: WithdrawOutcome }>("select outcome from withdraw_friendship($1)", [
        requestId,
      ]),
    );
    return (r.rows[0] as { outcome: WithdrawOutcome }).outcome;
  }

  async friends(userId: string): Promise<readonly FriendRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<FriendRow>(
        `select id, other_name as name, ${INSTANT("since")} as since, other_id as "accountId"
           from friendship where status = 'confirmed' order by lower(coalesce(other_name, '')), id`,
      ),
    );
    return r.rows;
  }

  async end(userId: string, friendId: string): Promise<"ended" | "not_found"> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: "ended" | "not_found" }>("select outcome from end_friendship($1)", [
        friendId,
      ]),
    );
    return (r.rows[0] as { outcome: "ended" | "not_found" }).outcome;
  }
}
