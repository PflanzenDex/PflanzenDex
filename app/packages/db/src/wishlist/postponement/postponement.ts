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

  /**
   * The account's postponements, newest first, each with the decisions and postponements strictly newer than its moment.
   * One pass: the Discover decisions and the postponements form one list, and a window counts the entries of the groups
   * before each row (`groups ... 1 preceding`), so equal moments share no count with each other.
   */
  async postponed(userId: string): Promise<readonly Postponement[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<Postponement>(
        `with events as (
            select w.created_at as at, null::text as name, null::int as times,
                   null::timestamptz as postponed_at, null::uuid as id
              from wish w
             where w.type = 'plant' and w.source = 'discover'
            union all
            select o.postponed_at as at, o.name, o.times::int, o.postponed_at, o.id
              from discover_postponement o
          ),
          counted as (
            select e.name, e.times, e.postponed_at, e.id,
                   count(*) over (order by e.at desc groups between unbounded preceding and 1 preceding)::int as since
              from events e
          )
          select name, times, postponed_at as "postponedAt", since
            from counted
           where id is not null
           order by postponed_at desc, id`,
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
