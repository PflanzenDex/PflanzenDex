import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";

// The shape is the type of `core` (type-only import through its public entry, AB-2).
import type { TradeNameRecord } from "@pflanzendex/core";

/**
 * The trade names of the given species with their sources, by name (US-VAR-01). Read as the caller's account under the
 * row rules: the creator reads its own proposals, reviewers the queue (P-04). A trade name without a source has `source`
 * null; a source comes with its link, license and day (FR-BES-29), all set or none (the citation check, migration 0045).
 */
export async function readTradeNames(
  pool: Pool,
  userId: string,
  speciesIds: readonly string[],
): Promise<readonly TradeNameRecord[]> {
  if (speciesIds.length === 0) return [];
  const r = await withAccount(pool, userId, (c) =>
    c.query<TradeNameRecord>(
      `select n.species_id as "speciesId", n.display as name,
              case when n.source is null then null
                   else jsonb_build_object('source', n.source, 'link', n.link, 'license', n.license,
                                           'retrievedOn', to_char(n.retrieved_on, 'YYYY-MM-DD')) end as source
         from species_name n
        where n.field = 'trade' and n.species_id = any($1::uuid[])
        order by n.species_id, n.norm`,
      [speciesIds],
    ),
  );
  return r.rows;
}
