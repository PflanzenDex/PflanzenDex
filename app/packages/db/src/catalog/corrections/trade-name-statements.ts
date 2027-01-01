import type { Pool, PoolClient } from "pg";
import { withAccount } from "../../kernel/index.ts";
// Shapes of `core` (type-only import through its public entry, AB-2).
import type { TradeNameHolder, TradeNameTarget } from "@pflanzendex/core";

/** The target of a trade-name proposal: an approved entry visible to the caller, and whether it holds `norm` already. */
export async function tradeNameTargetOf(
  pool: Pool,
  userId: string,
  speciesId: string,
  norm: string,
): Promise<TradeNameTarget | null> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<{
      latin_name: string;
      cultivar: string | null;
      status: string | null;
      holds: boolean;
    }>(
      `select s.latin_name, s.cultivar, species_status(s.id) as status,
              exists (select 1 from species_name sn where sn.species_id = s.id and sn.norm = $2) as holds
         from species s where s.id = $1`,
      [speciesId, norm],
    ),
  );
  const row = r.rows[0];
  if (!row || (row.status !== "curated" && row.status !== "reviewed")) return null;
  return { latinName: row.latin_name, cultivar: row.cultivar, holds: row.holds };
}

/**
 * The other approved entries that already hold the name of each open trade-name proposal: the duplicate hint of the
 * review list (US-VAR-01). The database function reads the names and returns only the ids and the latin names.
 */
export async function tradeNameHolders(c: PoolClient): Promise<Map<string, TradeNameHolder[]>> {
  const r = await c.query<{ correctionId: string; speciesId: string; latinName: string }>(
    `select correction_id as "correctionId", species_id as "speciesId", latin_name as "latinName"
       from open_trade_name_duplicates()`,
  );
  const byId = new Map<string, TradeNameHolder[]>();
  for (const x of r.rows) {
    const list = byId.get(x.correctionId) ?? [];
    list.push({ speciesId: x.speciesId, latinName: x.latinName });
    byId.set(x.correctionId, list);
  }
  return byId;
}
