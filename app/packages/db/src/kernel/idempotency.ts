import type { Pool } from "pg";
import { withAccount } from "./tenant.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { Begin, IdempotencyKey } from "@pflanzendex/core";
export type { Begin, IdempotencyKey };

type Row = { fingerprint: string; result: unknown; done: boolean };

/** How long a key is remembered; a write that waits on a device is sent within 60 days or not at all (US-QS-30). */
const KEY_DAYS = 90;

/**
 * Repeat guard in PostgreSQL. `begin` is atomic: the primary key (account, operation, key) lets exactly one of
 * concurrent calls through as `new`. Entries older than `KEY_DAYS` count as free. With `runningSeconds` a key that is
 * still running after that time counts as free too: its process died before it could release it. Only a caller whose
 * write is guarded by a second key may set it, because the first write may have happened (issue 3406).
 */
export class IdempotencyPostgres {
  constructor(
    private readonly pool: Pool,
    private readonly opt: { readonly runningSeconds?: number } = {},
  ) {}

  async begin(s: IdempotencyKey, fingerprint: string): Promise<Begin> {
    return withAccount(this.pool, s.userId, async (c) => {
      await c.query(
        `delete from idempotency where operation = $1 and key = $2 and (created_at < now() - make_interval(days => $3)
           or (not done and created_at < now() - make_interval(secs => $4::double precision)))`,
        [s.operation, s.key, KEY_DAYS, this.opt.runningSeconds ?? null],
      );
      const fresh = await c.query(
        `insert into idempotency (account_id, operation, key, fingerprint) values ($1, $2, $3, $4)
         on conflict do nothing`,
        [s.userId, s.operation, s.key, fingerprint],
      );
      if (fresh.rowCount === 1) return { kind: "fresh" };
      const r = await c.query<Row>(
        `select fingerprint, result, done from idempotency where operation = $1 and key = $2`,
        [s.operation, s.key],
      );
      const z = r.rows[0] as Row;
      // A conflict tells a finished write (with its saved result, US-QS-03) from one that still runs (a running key).
      if (z.fingerprint !== fingerprint)
        return z.done ? { kind: "conflict", done: true, result: z.result } : { kind: "running" };
      return z.done ? { kind: "repeat", result: z.result } : { kind: "running" };
    });
  }

  async complete(s: IdempotencyKey, result: unknown): Promise<void> {
    await withAccount(this.pool, s.userId, (c) =>
      c.query(`update idempotency set result = $3, done = true where operation = $1 and key = $2`, [
        s.operation,
        s.key,
        JSON.stringify(result),
      ]),
    );
  }

  async discard(s: IdempotencyKey): Promise<void> {
    await withAccount(this.pool, s.userId, (c) =>
      c.query(`delete from idempotency where operation = $1 and key = $2`, [s.operation, s.key]),
    );
  }
}
