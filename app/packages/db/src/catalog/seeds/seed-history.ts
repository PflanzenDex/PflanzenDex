// The seed history (DM-BES-11): the applied files of `catalog_seed_history`, and the refusal of a history that the folder
// contradicts. Kept apart from the runner (its own file size limit).
import type { Pool } from "pg";
import type { SeedIssue } from "./seed-types.ts";

/** The applied files of the history: name and checksum (DM-BES-11). */
export async function appliedHistory(pool: Pool): Promise<Map<string, string>> {
  const r = await pool.query<{ name: string; checksum: string }>(
    "select name, checksum from catalog_seed_history",
  );
  return new Map(r.rows.map((row) => [row.name, row.checksum]));
}

/** The series letter of a file name: `V` for the catalog seeds, `C` for the care seeds (FR-BES-30). */
const seriesOf = (name: string): string => name.charAt(0);

/**
 * Refuses a history that the folder contradicts: a changed or missing applied file, a new file below an applied one of
 * its series. The two series have their own versions: a new `C` file is not compared with the `V` files.
 */
export function historyIssues(
  seeds: readonly { name: string; version: number; checksum: string }[],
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
  const latest = new Map<string, number>();
  for (const s of seeds) {
    if (!applied.has(s.name)) continue;
    const series = seriesOf(s.name);
    latest.set(series, Math.max(latest.get(series) ?? 0, s.version));
  }
  for (const seed of seeds) {
    const top = latest.get(seriesOf(seed.name)) ?? 0;
    if (!applied.has(seed.name) && seed.version < top)
      issues.push({
        file: seed.name,
        row: null,
        rule: "order",
        message: "a seed below an applied seed is new: use a new version",
      });
  }
  return issues;
}
