import type { Pool, PoolClient } from "pg";
import { withAccount } from "../kernel/index.ts";
import type { EntryRepointer } from "../catalog/index.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { WishChange, WishPurchase, WishRow, WishValues } from "@pflanzendex/core";
export type { WishChange, WishPurchase, WishRow, WishValues };

export const COLUMNS = `id, name, german, target_zone_id as "targetZoneId", difficulty, reasoning, image_url as "imageUrl",
  image_source as "imageSource", license, image_object as "imageObject", type, status, specimen_id as "specimenId"`;

/** The plant wish with the ID as the row rules show it to the account; `undefined` when there is none (or it is foreign). */
export async function findWish(c: PoolClient, wishId: string): Promise<WishRow | undefined> {
  const r = await c.query<WishRow>(`select ${COLUMNS} from wish where id = $1 and type = 'plant'`, [
    wishId,
  ]);
  return r.rows[0];
}

/**
 * The one-statement move of a plant wish (buy, discard, reopen, zone): `sql` takes the wish ID as `$1` and returns the
 * changed row, which is `changed: true`. When it changes nothing, the wish that stands is read and `explain` says why:
 * the same wish with `changed: false`, or a refusal. A wish the row rules hide (another account) is `not_found`.
 */
export async function moveWish<R extends string>(
  c: PoolClient,
  sql: string,
  values: readonly [wishId: string, ...rest: unknown[]],
  explain: (wish: WishRow) => WishChange | R,
): Promise<WishChange | "not_found" | R> {
  const changed = await c.query<WishRow>(sql, [...values]);
  if (changed.rows[0]) return { wish: changed.rows[0], changed: true };
  const wish = await findWish(c, values[0]);
  return wish ? explain(wish) : "not_found";
}

/**
 * Inserts a wish of the account. A Discover Yes or No (`lastDecision`, US-ENT-04) first moves the mark of the account's
 * last decision away from its earlier wish, under a lock per account, so two decisions at once cannot both hold it. A
 * refused insert (name taken) rolls the move back with the transaction, since the caller runs it in one.
 */
export async function insertWish(c: PoolClient, userId: string, v: WishValues) {
  if (v.lastDecision !== undefined) {
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`wish-last-decision:${userId}`]);
    await c.query(
      "update wish set last_decision = null where account_id = $1 and last_decision is not null",
      [userId],
    );
  }
  return c.query<WishRow>(
    `insert into wish (account_id, name, german, target_zone_id, difficulty, reasoning, image_url, image_source, license, name_key, source, decided_at, status, last_decision)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning ${COLUMNS}`,
    [
      userId,
      v.name,
      v.german,
      v.targetZoneId,
      v.difficulty,
      v.reasoning,
      v.imageUrl,
      v.imageSource,
      v.license,
      v.nameKey,
      v.source ?? "manual",
      v.decidedAt ?? null,
      v.status ?? "wishlist",
      v.lastDecision ?? null,
    ],
  );
}

/**
 * A wish named after a merged cultivar entry takes the name of the remaining one, for every keeper (US-VAR-03). The move
 * is `wishlist_merge_entry` of the migration 0050; it returns the number of wishes only (P-05).
 */
export const WISHLIST_ENTRY_REPOINTER: EntryRepointer = {
  kind: "wish",
  count: async (client, p) => {
    const r = await client.query<{ wishes: number }>(
      "select wishlist_merge_entry($1, $2, false)::int as wishes",
      [p.fromSpeciesId, p.intoSpeciesId],
    );
    return { wishes: r.rows[0]?.wishes ?? 0 };
  },
  repoint: async (client, p) => {
    await client.query("select wishlist_merge_entry($1, $2, true)", [
      p.fromSpeciesId,
      p.intoSpeciesId,
    ]);
  },
};

/**
 * Whether the account holds an open or bought plant wish: the rows of `open` and `bought` together, answered by one
 * `exists` on the same rows (NFR-12, US-ONB-05). The row rules apply as for the lists; runs as the account of the
 * caller (P-04). A function beside the rows, because `WishesPostgres` is at the file size limit.
 */
export async function hasOpenOrBoughtWish(pool: Pool, userId: string): Promise<boolean> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<{ found: boolean }>(
      `select exists(select 1 from wish where type = 'plant' and status in ('wishlist', 'bought')) as found`,
    ),
  );
  return r.rows[0]?.found === true;
}
