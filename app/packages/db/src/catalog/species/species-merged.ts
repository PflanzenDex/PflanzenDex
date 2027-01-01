// Where an entry that is gone leads to: the merge of two approved cultivar entries (US-VAR-03, `catalog_merge`, open to
// every account) and the merge of a keeper's proposal into a species (US-BES-10, the creator's review case).

import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";

/** The species that an entry went into; `cultivar`: by the merge of two approved cultivar entries. */
export interface MergedTarget {
  readonly id: string;
  readonly latinName: string;
  readonly cultivar: boolean;
}

/** `$1`: the entry that is gone. A cultivar merge wins over the review case, which the same merge wrote too. */
const MERGED_INTO = `select t.id, t.latin_name as "latinName", w.cultivar from (
      select m.into_species_id as target, true as cultivar from catalog_merge m where m.from_species_id = $1
    union all
      select v.merged_into, false from review_case v
       where v.object_kind = 'species' and v.object_id = $1 and v.status = 'merged'
         and v.account_id = current_account()
    ) w join species t on t.id = w.target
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
  return target?.cultivar ? target.id : null;
}
