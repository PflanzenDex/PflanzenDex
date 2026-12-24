// Applies the rows of one care file (FR-BES-30, catalog-seed-format.md "How the runner applies a care row"): each row
// fills the unknown care values of the approved entry its name key matches, inside the caller's transaction.
import type { PoolClient } from "pg";
import { nameKey } from "../name-key.ts";
import type { SeedSource } from "../seed-types.ts";
import {
  bumpVersion,
  matchSpeciesIds,
  saveCareProvenance,
  setDormancyIfUnknown,
  setIfUnknown,
  type CareColumn,
  type CareField,
} from "./care-store.ts";
import type { CareRow, CareValueKey } from "./care-types.ts";

/**
 * What the rows of a care file did: values set, rows skipped (no entry), rows ambiguous (two entries), rows duplicate (an
 * entry an earlier row of the file names already), values kept.
 */
export interface CareReport {
  set: number;
  readonly skipped: string[];
  readonly kept: string[];
  readonly ambiguous: string[];
  readonly duplicate: string[];
}

/** One value of a row: its provenance field, the text stored, its source and whether the entry took it. */
interface Fill {
  readonly field: CareField;
  readonly value: string;
  readonly source: SeedSource;
  readonly done: boolean;
}

/** The source of a value; the check guarantees one for every set value, so a missing one is an internal error. */
function sourceOf(row: CareRow, key: CareValueKey): SeedSource {
  const source = row.sources[key];
  if (!source) throw new Error(`the care value ${key} of ${row.latin} has no source`);
  return source;
}

/** The entry and the row that the values of one row are tried on. */
interface Target {
  readonly client: PoolClient;
  readonly id: string;
  readonly row: CareRow;
}

/** Tries one column: the value is stored only when the entry has none in it yet. */
async function tryColumn(
  t: Target,
  key: CareValueKey,
  column: CareColumn,
  value: number | string,
): Promise<Fill> {
  return {
    field: column,
    value: String(value),
    source: sourceOf(t.row, key),
    done: await setIfUnknown(t.client, t.id, column, value),
  };
}

/** Tries every value of the row on one entry (dormancy as one field: both columns or none). */
async function tryFills(t: Target): Promise<Fill[]> {
  const { difficulty, wateringHint, substrate, dormancy } = t.row.values;
  const fills: Fill[] = [];
  if (difficulty !== undefined) {
    fills.push(await tryColumn(t, "difficulty", "difficulty", difficulty));
  }
  if (wateringHint !== undefined) {
    fills.push(await tryColumn(t, "wateringHint", "watering_hint", wateringHint));
  }
  if (substrate !== undefined) {
    fills.push(await tryColumn(t, "substrate", "substrate", substrate));
  }
  if (dormancy !== undefined) {
    fills.push({
      field: "dormancy",
      value: `${dormancy.from}/${dormancy.until}`,
      source: sourceOf(t.row, "dormancy"),
      done: await setDormancyIfUnknown(t.client, t.id, dormancy.from, dormancy.until),
    });
  }
  return fills;
}

/**
 * Applies the rows of one care file in the order of the file. A row whose name key matches no approved entry is
 * skipped; one that matches two is ambiguous and writes nothing. A row whose entry an earlier row of the file already
 * named (its Latin name and a synonym of one entry, say) is a duplicate: it writes nothing and is not kept either. An
 * entry that takes at least one value rises one version for the whole file (FR-BES-12) and gets one provenance row per
 * value it takes (DM-BES-06).
 */
export async function applyCareRows(
  client: PoolClient,
  rows: readonly CareRow[],
): Promise<CareReport> {
  const report: CareReport = { set: 0, skipped: [], kept: [], ambiguous: [], duplicate: [] };
  const bumped = new Map<string, number>();
  const resolved = new Set<string>();
  for (const row of rows) {
    const ids = await matchSpeciesIds(client, nameKey(row.latin));
    const [id] = ids;
    if (id === undefined) {
      report.skipped.push(row.latin);
      continue;
    }
    if (ids.length > 1) {
      report.ambiguous.push(row.latin);
      continue;
    }
    if (resolved.has(id)) {
      report.duplicate.push(row.latin);
      continue;
    }
    resolved.add(id);
    const fills = await tryFills({ client, id, row });
    for (const f of fills) if (!f.done) report.kept.push(`${row.latin}: ${f.field}`);
    const set = fills.filter((f) => f.done);
    if (set.length === 0) continue;
    report.set += set.length;
    const version = bumped.get(id) ?? (await bumpVersion(client, id));
    bumped.set(id, version);
    for (const f of set) {
      await saveCareProvenance(client, {
        speciesId: id,
        version,
        field: f.field,
        value: f.value,
        source: f.source,
      });
    }
  }
  return report;
}
