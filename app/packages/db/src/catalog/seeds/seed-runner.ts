// Applies the versioned catalog seeds (US-BES-12, FR-BES-28, FR-BES-30, DM-BES-11): the V seeds in version order, then the
// care seeds (C) in version order. Each file runs once, in one transaction under an advisory lock, with its history row.
// A refused check or a changed applied file writes nothing.
import type { Pool, PoolClient } from "pg";
import {
  beginPlain,
  enterApplicationRole,
  inTransaction,
  LONG_LIMITS,
} from "../../kernel/index.ts";
import { applyCareRows, type CareReport } from "./care/care-apply.ts";
import type { CareSeedFile } from "./care/care-types.ts";
import { appliedHistory, historyIssues } from "./seed-history.ts";
import { applyRows, type RowsReport } from "./seed-apply.ts";
import { checkSeedFolder } from "./seed-check.ts";
import { readSeedFolder, type SeedText } from "./seed-folder.ts";
import type { PendingProvenance } from "./seed-values.ts";
import type { SeedFile, SeedIssue } from "./seed-types.ts";

const LOCK_KEY = "catalog-seeds";

/** What the runner did with one file: applied now, or applied before and left as it is. */
export interface SeedReport extends RowsReport {
  readonly name: string;
  readonly state: "applied" | "unchanged";
  /** Care seeds: the values the file set on existing entries (0 for a V seed). */
  readonly set: number;
  /** Care seeds: `<Latin name>: <field>` for each value the entry had already (FR-BES-19; no provenance row). */
  readonly kept: readonly string[];
  /** Care seeds: the Latin names that match two entries; nothing is written for them. */
  readonly ambiguous: readonly string[];
  /** Care seeds: the Latin names whose entry an earlier row of the same file names; nothing is written for them. */
  readonly duplicate: readonly string[];
}

/** The writes of one file, as the report shows them. */
type Writes = Omit<SeedReport, "name" | "state">;

/** A seed folder that the runner refuses: every finding, nothing written. */
export class CatalogSeedError extends Error {
  constructor(readonly issues: readonly SeedIssue[]) {
    super(
      issues
        .map((i) => `${i.file}${i.row === null ? "" : `, row ${i.row}`}: ${i.rule}: ${i.message}`)
        .join("\n"),
    );
    this.name = "CatalogSeedError";
  }
}

/**
 * Writes one provenance row with owner rights (DM-BES-06): origin `source` with its source, link, license and day, or
 * origin `operator` with no source (ADR 0026, the trade names that no single source states all of).
 */
async function saveProvenance(client: PoolClient, p: PendingProvenance): Promise<void> {
  await client.query(
    `insert into catalog_field_provenance (species_id, field, version, value, origin, source, link, license, retrieved_on)
     values ($1, $2, 1, $3, $4, $5, $6, $7, $8)`,
    [
      p.speciesId,
      p.field,
      p.value,
      p.origin,
      p.source?.source ?? null,
      p.source?.url ?? null,
      p.source?.license ?? null,
      p.source?.retrievedOn ?? null,
    ],
  );
}

/** The writes of one V seed: the rows as the operator under the row rules, then provenance with owner rights. */
async function writeV(client: PoolClient, seed: SeedFile, operator: string): Promise<Writes> {
  // A load writes many rows in one transaction: the long-operation limits (NFR-12).
  await enterApplicationRole(client, LONG_LIMITS, [["app.account_id", operator]]);
  const { report, provenance } = await applyRows(client, operator, seed.name, seed.rows);
  // Back to the owner of the transaction: provenance and history have no policy for the application role.
  await client.query("reset role");
  for (const p of provenance) await saveProvenance(client, p);
  return { ...report, set: 0, kept: [], ambiguous: [], duplicate: [] };
}

/** The writes of one care seed: the fill of the unknown values, with the catalog fill policy (as the fill job does). */
async function writeC(client: PoolClient, seed: CareSeedFile): Promise<Writes> {
  await client.query("select set_config('app.catalog_fill', 'on', true)");
  const report: CareReport = await applyCareRows(client, seed.rows);
  return {
    created: 0,
    skipped: report.skipped,
    folded: [],
    heldTradeNames: [],
    set: report.set,
    kept: report.kept,
    ambiguous: report.ambiguous,
    duplicate: report.duplicate,
  };
}

/**
 * One file in one transaction: the lock, the history check again, the writes of the file, then the history row. A
 * second runner waits for the lock, then finds the file in the history and changes nothing.
 */
async function applyOnce(
  pool: Pool,
  seed: { name: string; checksum: string },
  write: (client: PoolClient) => Promise<Writes>,
): Promise<SeedReport> {
  const empty: Writes = {
    created: 0,
    skipped: [],
    folded: [],
    heldTradeNames: [],
    set: 0,
    kept: [],
    ambiguous: [],
    duplicate: [],
  };
  return inTransaction(pool, beginPlain, async (client) => {
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [LOCK_KEY]);
    const done = await client.query<{ checksum: string }>(
      "select checksum from catalog_seed_history where name = $1",
      [seed.name],
    );
    const before = done.rows[0];
    if (before) {
      if (before.checksum !== seed.checksum)
        throw new CatalogSeedError([
          { file: seed.name, row: null, rule: "history", message: "an applied seed changed" },
        ]);
      return { ...empty, name: seed.name, state: "unchanged" };
    }
    const writes = await write(client);
    await client.query("insert into catalog_seed_history (name, checksum) values ($1, $2)", [
      seed.name,
      seed.checksum,
    ]);
    return { ...writes, name: seed.name, state: "applied" };
  });
}

/**
 * Applies the seed files given (name and content) for the operator account. The whole folder is checked first; any
 * finding, a changed applied file or a new file below an applied one of its series refuses the run before the first write.
 */
export async function applySeeds(
  pool: Pool,
  files: readonly SeedText[],
  operator: string,
  today: string,
): Promise<SeedReport[]> {
  const checked = checkSeedFolder(files, today);
  if (checked.issues.length > 0) throw new CatalogSeedError(checked.issues);
  const issues = historyIssues([...checked.seeds, ...checked.care], await appliedHistory(pool));
  if (issues.length > 0) throw new CatalogSeedError(issues);
  const reports: SeedReport[] = [];
  for (const seed of checked.seeds) {
    reports.push(await applyOnce(pool, seed, (client) => writeV(client, seed, operator)));
  }
  for (const seed of checked.care) {
    reports.push(await applyOnce(pool, seed, (client) => writeC(client, seed)));
  }
  return reports;
}

/** Reads the seed folder and applies it (see `applySeeds`). */
export async function applyCatalogSeeds(
  pool: Pool,
  dir: string,
  operator: string,
  today: string,
): Promise<SeedReport[]> {
  return applySeeds(pool, await readSeedFolder(dir), operator, today);
}
