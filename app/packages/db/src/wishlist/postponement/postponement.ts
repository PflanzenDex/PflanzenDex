import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { Postponement, PostponementStore } from "@pflanzendex/core";

/**
 * Adapter of the port `PostponementStore` (US-ENT-12, DM-ENT-02). Every call runs as the account of the caller under the
 * row rules (P-04, P-05). `since` counts what the stack's draw reads: the Discover decisions (plant wishes of source
 * `discover`, Yes and No) and the other postponements stored after the moment of the species.
 */
export class PostponementsPostgres implements PostponementStore {
  constructor(private readonly pool: Pool) {}

  /** The account's postponements, newest first, each with the decisions and postponements since its moment. */
  async postponed(userId: string): Promise<readonly Postponement[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<Postponement>(
        `select p.name, p.times::int as times, p.postponed_at as "postponedAt",
            ((select count(*) from wish w
               where w.type = 'plant' and w.source = 'discover' and w.created_at > p.postponed_at)
             + (select count(*) from discover_postponement o where o.postponed_at > p.postponed_at))::int as since
           from discover_postponement p
          order by p.postponed_at desc, p.id`,
      ),
    );
    return r.rows;
  }

  /** The names of the account's last Discover decisions (Yes or No), newest first, at most `limit`. */
  async recentDecisions(userId: string, limit: number): Promise<readonly string[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ name: string }>(
        `select name from wish
          where type = 'plant' and source = 'discover'
          order by created_at desc, id desc
          limit $1`,
        [limit],
      ),
    );
    return r.rows.map((row) => row.name);
  }

  /** One "Später": a new record, or one more time on the record of the species; its moment moves to `at`. */
  async postpone(
    userId: string,
    values: { readonly name: string; readonly nameKey: string; readonly at: Date },
  ): Promise<void> {
    await withAccount(this.pool, userId, (c) =>
      c.query(
        `insert into discover_postponement (account_id, name, name_key, times, postponed_at)
         values ($1, $2, $3, 1, $4)
         on conflict (account_id, name_key) do update
           set name = excluded.name, times = discover_postponement.times + 1, postponed_at = excluded.postponed_at`,
        [userId, values.name, values.nameKey, values.at],
      ),
    );
  }
}
