import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { ensureOperatorAccount } from "@pflanzendex/db";
import { normalize, parseLatin } from "@pflanzendex/core";
import type { SeedRow } from "./species-list.ts";

// Writes demo species as an operator batch (`curated`, FR-BES-11) on a superuser connection, which is the only way
// to create `created_by = 'operator'` rows outside the application. Difficulty, default level and lux need (#1003) and
// growth measure, etiolation signs and success criteria (#1005) are never written: without a source they stay unknown
// (P-08). The text is shown to users, so it is German (US-QS-24); migration 0098 renames the rows written before.
export const SEED_SOURCE =
  "Dev-Seed: Namen und Familie aus allgemeinem botanischem Wissen; Schwierigkeit und Lichtbedarf unbekannt";

/** Inserts one species with its names and its `curated` review case (same transaction as the caller). */
async function insertSpecies(
  client: PoolClient,
  owner: string,
  [latin, german, english, famLatin, famGerman]: SeedRow,
  parsed: NonNullable<ReturnType<typeof parseLatin>>,
): Promise<void> {
  // The review case comes first: the species row references it (species_object_kind_id_fkey), while the case names the
  // species by its id only. So no foreign key is violated and the seed needs no `session_replication_role`, which only a
  // superuser may set (the test host runs the seed as its schema owner, US-ACC-07).
  const id = randomUUID();
  await client.query(
    "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'curated')",
    [owner, id],
  );
  await client.query(
    `insert into species (id, created_by, latin_name, genus, epithet, german_name, english_name, family_latin,
       family_german, source)
     values ($9, 'operator', $1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      parsed.display,
      parsed.genus,
      parsed.epithet,
      german,
      english,
      famLatin,
      famGerman,
      SEED_SOURCE,
      id,
    ],
  );
  await client.query(
    `insert into species_name (species_id, field, display, norm)
     select $1, * from unnest($2::text[], $3::text[], $4::text[])`,
    [
      id,
      ["latin", "german", "english"],
      [parsed.display, german, english],
      [latin, german, english].map(normalize),
    ],
  );
}

/** Adds the species that are not in the catalog yet; returns how many it created and the account that owns them. */
export async function seedCatalog(
  pool: Pool,
  rows: readonly SeedRow[],
  subject = "catalog-seed",
): Promise<{ created: number; owner: string }> {
  // The batch acts as its operator account (#991): a curated case needs a reviewer, and `is_reviewer()` reads the role rows.
  const owner = await ensureOperatorAccount(pool, subject);
  let created = 0;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.account_id', $1, true)", [owner]);
    for (const row of rows) {
      const latin = row[0];
      const parsed = parseLatin(latin);
      if (!parsed) throw new Error(`not a species name: ${latin}`);
      const exists = await client.query(
        "select 1 from species_name where field = 'latin' and norm = $1",
        [normalize(latin)],
      );
      if (exists.rowCount) continue;
      await insertSpecies(client, owner, row, parsed);
      created++;
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
  return { created, owner };
}
