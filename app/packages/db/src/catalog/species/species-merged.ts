// Where an entry that is gone leads to: the merge of two approved cultivar entries (US-VAR-03, `catalog_merge`, open to
// every account) and the merge of a keeper's proposal into a species (US-BES-10, the creator's review case).

import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";
import { VISIBLE } from "./species-read.ts";

/**
 * The species that an entry went into; `cultivar`: by the merge of two approved cultivar entries. `id` is `null` when
 * the target is not visible to the account any more (taken back, or its creator erased it, US-BES-10); `latinName` then
 * is the name the merge stored, so the kept profile still has a name to show.
 */
export interface MergedTarget {
  readonly id: string | null;
  readonly latinName: string;
  readonly cultivar: boolean;
}

/**
 * `$1`: the entry that is gone. A cultivar merge wins over the review case, which the same merge wrote too. The target is
 * joined under the app's visibility (`VISIBLE`), so a reviewer reading it by row rule gets no id either. A proposal's
 * target may be gone (US-BES-10): the case keeps the Latin name the merge stored, and a gone cultivar target yields no row.
 */
const MERGED_INTO = `select t.id, coalesce(w.stored_name, t.latin_name) as "latinName", w.cultivar from (
      select m.into_species_id as target, null::text as stored_name, true as cultivar from catalog_merge m
       where m.from_species_id = $1
    union all
      select v.merged_into, v.merged_into_latin_name, false from review_case v
       where v.object_kind = 'species' and v.object_id = $1 and v.status = 'merged'
         and v.account_id = current_account()
    ) w left join lateral (select a.id, a.latin_name from species a where a.id = w.target and ${VISIBLE}) t on true
    where t.id is not null or not w.cultivar
    order by w.cultivar desc limit 1`;

export async function mergedTarget(
  pool: Pool,
  userId: string,
  id: string,
): Promise<MergedTarget | null> {
  const r = await withAccount(pool, userId, (c) => c.query<MergedTarget>(MERGED_INTO, [id]));
  return r.rows[0] ?? null;
}

/** The cultivar entry that the merged entry `id` went into; the record names catalog entries only. */
export async function mergedEntry(pool: Pool, userId: string, id: string): Promise<string | null> {
  const target = await mergedTarget(pool, userId, id);
  return target?.cultivar && target.id ? target.id : null;
}
