// The writes of the rows of one seed (US-BES-12, FR-BES-29, DM-VAR-01), run as the operator account under the row rules of
// the application role. The runner writes the provenance rows and the history row afterwards, with owner rights.
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { catalogSeedSource } from "@pflanzendex/core";
import { nameKey } from "./name-key.ts";
import {
  addSynonyms,
  findByGbif,
  findEntry,
  findGenusEntry,
  insertEntry,
  insertNames,
  storeTradeNames,
} from "./seed-store.ts";
import type { SeedRow } from "./seed-types.ts";
import {
  cultivarValues,
  genusOf,
  namesOf,
  provenanceOf,
  speciesValues,
  tradeNameSources,
  type PendingProvenance,
} from "./seed-values.ts";

/** What the rows of a seed did: created entries, skipped rows (name key exists), folded rows and held trade names. */
export interface RowsReport {
  created: number;
  readonly skipped: string[];
  readonly folded: string[];
  readonly heldTradeNames: string[];
}

export interface RowsResult {
  readonly report: RowsReport;
  readonly provenance: PendingProvenance[];
}

/** What one row needs besides its own values: the connection, the operator account, the seed and the report. */
interface RowContext {
  readonly client: PoolClient;
  readonly operator: string;
  readonly seedName: string;
  readonly report: RowsReport;
}

/**
 * The species a cultivar row links to. Its species is in this or an earlier seed, so the runner has written it or folded it
 * (synonym); a missing one is a broken run. A cultivar without a species links to the approved entry of its genus alone when
 * there is one, and to none otherwise (owner decision 2026-12-31).
 */
async function parentOf(client: PoolClient, row: SeedRow): Promise<string | null> {
  if (row.species === null) return findGenusEntry(client, nameKey(genusOf(row.latin)));
  const parent = await findEntry(client, nameKey(row.species), true);
  if (!parent) throw new Error(`the species of ${row.latin} is not in the catalog`);
  return parent;
}

/** Writes one row; returns the id of the entry it created, or null when the row changed nothing. */
async function applyRow(ctx: RowContext, row: SeedRow): Promise<string | null> {
  const { client, operator, report } = ctx;
  if (await findEntry(client, nameKey(row.latin), false)) {
    report.skipped.push(row.latin);
    return null;
  }
  const source = catalogSeedSource(ctx.seedName);
  const id = randomUUID();
  if (row.kind === "species") {
    const target =
      row.gbifAcceptedKey === null ? null : await findByGbif(client, row.gbifAcceptedKey);
    if (target) {
      await addSynonyms(client, target, [row.latin, ...row.synonyms]);
      report.folded.push(row.latin);
      return null;
    }
    await insertEntry(client, operator, speciesValues(id, row, source));
  } else {
    const parent = await parentOf(client, row);
    await insertEntry(client, operator, cultivarValues(id, parent, row, source));
  }
  await insertNames(client, id, namesOf(row));
  report.heldTradeNames.push(...(await storeTradeNames(client, id, tradeNameSources(row))));
  report.created += 1;
  return id;
}

/**
 * Applies the rows of one seed in the order of the file, inside the caller's transaction (the application role is
 * already entered for `operator`). A row whose name key an entry has is skipped; a species whose GBIF key an entry has
 * is folded into it as a synonym; a cultivar becomes its own entry linked to its species (FR-BES-29, DM-VAR-01).
 */
export async function applyRows(
  client: PoolClient,
  operator: string,
  seedName: string,
  rows: readonly SeedRow[],
): Promise<RowsResult> {
  const report: RowsReport = { created: 0, skipped: [], folded: [], heldTradeNames: [] };
  const provenance: PendingProvenance[] = [];
  for (const row of rows) {
    const id = await applyRow({ client, operator, seedName, report }, row);
    if (id) provenance.push(...provenanceOf(id, row));
  }
  return { report, provenance };
}
