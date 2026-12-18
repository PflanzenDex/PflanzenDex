// Applies the versioned catalog seeds in version order (US-BES-12, FR-BES-28, DM-BES-11): each seed once, in one
// transaction under an advisory lock, with its history row. A refused check or a changed applied seed writes nothing.
import type { Pool, PoolClient } from "pg";
import {
  beginPlain,
  enterApplicationRole,
  inTransaction,
  LONG_LIMITS,
} from "../../kernel/index.ts";
import { applyRows, type RowsReport } from "./seed-apply.ts";
import { checkSeedFolder } from "./seed-check.ts";
import { readSeedFolder, type SeedText } from "./seed-folder.ts";
import type { PendingProvenance } from "./seed-values.ts";
import type { SeedFile, SeedIssue } from "./seed-types.ts";

const LOCK_KEY = "catalog-seeds";

/** What the runner did with one seed: applied now, or applied before and left as it is. */
export interface SeedReport extends RowsReport {
  readonly name: string;
  readonly state: "applied" | "unchanged";
}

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

/** The applied seeds of the history: name and checksum (DM-BES-11). */
async function appliedHistory(pool: Pool): Promise<Map<string, string>> {
  const r = await pool.query<{ name: string; checksum: string }>(
    "select name, checksum from catalog_seed_history",
  );
  return new Map(r.rows.map((row) => [row.name, row.checksum]));
}

/** Refuses a history that the folder contradicts: a changed or missing applied seed, a new seed below an applied one. */
function historyIssues(
  seeds: readonly SeedFile[],
  applied: ReadonlyMap<string, string>,
): SeedIssue[] {
  const issues: SeedIssue[] = [];
  const byName = new Map(seeds.map((s) => [s.name, s]));
  for (const [name, checksum] of applied) {
    const seed = byName.get(name);
    if (!seed)
      issues.push({
        file: name,
        row: null,
        rule: "history",
        message: "an applied seed is missing from the folder",
      });
    else if (seed.checksum !== checksum)
      issues.push({
        file: name,
        row: null,
        rule: "history",
        message: "an applied seed changed (checksum differs)",
      });
  }
  const latest = Math.max(0, ...seeds.filter((s) => applied.has(s.name)).map((s) => s.version));
  for (const seed of seeds) {
    if (!applied.has(seed.name) && seed.version < latest)
      issues.push({
        file: seed.name,
        row: null,
        rule: "order",
        message: "a seed below an applied seed is new: use a new version",
      });
  }
  return issues;
}

/** Writes one provenance row with owner rights (DM-BES-06): origin `source`, its link, license and day. */
async function saveProvenance(client: PoolClient, p: PendingProvenance): Promise<void> {
  await client.query(
    `insert into catalog_field_provenance (species_id, field, version, value, origin, source, link, license, retrieved_on)
     values ($1, $2, 1, $3, 'source', $4, $5, $6, $7)`,
    [
      p.speciesId,
      p.field,
      p.value,
      p.source.source,
      p.source.url,
      p.source.license,
      p.source.retrievedOn,
    ],
  );
}

/** One seed in one transaction: the lock, the history check again, the rows as the operator, then owner rights. */
async function applyOne(pool: Pool, seed: SeedFile, operator: string): Promise<SeedReport> {
  const empty: RowsReport = { created: 0, skipped: [], folded: [], heldTradeNames: [] };
  return inTransaction(pool, beginPlain, async (client) => {
    // One runner at a time: a second start waits, then finds the seed in the history and changes nothing.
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
    // A load writes many rows in one transaction: the long-operation limits (NFR-12).
    await enterApplicationRole(client, LONG_LIMITS, [["app.account_id", operator]]);
    const { report, provenance } = await applyRows(client, operator, seed.name, seed.rows);
    // Back to the owner of the transaction: provenance and history have no policy for the application role.
    await client.query("reset role");
    for (const p of provenance) await saveProvenance(client, p);
    await client.query("insert into catalog_seed_history (name, checksum) values ($1, $2)", [
      seed.name,
      seed.checksum,
    ]);
    return { ...report, name: seed.name, state: "applied" };
  });
}

/**
 * Applies the seed files given (name and content) for the operator account. The whole folder is checked first; any
 * finding, a changed applied seed or a new seed below an applied one refuses the run before the first write.
 */
export async function applySeeds(
  pool: Pool,
  files: readonly SeedText[],
  operator: string,
  today: string,
): Promise<SeedReport[]> {
  const checked = checkSeedFolder(files, today);
  if (checked.issues.length > 0) throw new CatalogSeedError(checked.issues);
  const issues = historyIssues(checked.seeds, await appliedHistory(pool));
  if (issues.length > 0) throw new CatalogSeedError(issues);
  const reports: SeedReport[] = [];
  for (const seed of checked.seeds) reports.push(await applyOne(pool, seed, operator));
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
