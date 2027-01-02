import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// Same shape as the interface in `core` (structurally equal; `db` does not import `core`).
export interface AiLogRow {
  readonly id: string;
  readonly connectionId: string;
  readonly clientName: string;
  readonly operation: string;
  readonly effect: string;
  readonly createdAt: string;
  readonly undoneAt: string | null;
}

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

/** Adapter for the log of AI actions (US-KI-10, DM-KI-04); every call runs as the account of the caller (P-04). */
export class AiLogPostgres {
  constructor(private readonly pool: Pool) {}

  /**
   * The entry keeps the name the connection has now (US-KI-07, DM-KI-04). The name is a scalar subquery in `values`, not
   * `insert ... select`: a connection id of another account then gets no name and fails on the foreign key, loudly.
   */
  async record(
    userId: string,
    entry: { connectionId: string; operation: string; effect: string },
    now: Date,
  ): Promise<void> {
    await withAccount(this.pool, userId, (c) =>
      c.query(
        `insert into ai_log (account_id, connection_id, operation, effect, created_at, client_name)
         values ($1, $2, $3, $4, $5,
                 (select client_name from ai_connection where id = $2 and account_id = $1))`,
        [userId, entry.connectionId, entry.operation, entry.effect.slice(0, 500), now],
      ),
    );
  }

  /** Logged calls of one connection since the instant (US-KI-06). */
  async countSince(userId: string, connectionId: string, since: Date): Promise<number> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ n: number }>(
        "select count(*)::int as n from ai_log where connection_id = $1 and created_at >= $2",
        [connectionId, since],
      ),
    );
    return r.rows[0]?.n ?? 0;
  }

  /** Newest first. */
  async list(userId: string, limit: number): Promise<readonly AiLogRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<AiLogRow>(
        `select l.id, l.connection_id as "connectionId",
                coalesce(l.client_name, k.client_name) as "clientName", l.operation, l.effect,
                to_char(l.created_at at time zone 'UTC', ${ISO}) as "createdAt",
                to_char(l.undone_at at time zone 'UTC', ${ISO}) as "undoneAt"
           from ai_log l join ai_connection k on k.id = l.connection_id and k.account_id = l.account_id
          order by l.created_at desc, l.id desc limit $1`,
        [limit],
      ),
    );
    return r.rows;
  }
}
