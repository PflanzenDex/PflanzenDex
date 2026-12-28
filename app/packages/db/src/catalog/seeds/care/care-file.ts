// The top-level object of a care seed file (catalog-seed-format.md, "Top-level object of a care seed"), its rows through
// care-row.ts, and the two file rules of a care file: the sort by name key and no duplicate name key (rules 2 and 3).
import { nameKey } from "../name-key.ts";
import { checkedRows, isRecord, sameKeys, withSeedDocument } from "../seed-problem.ts";
import { SEED_FORMAT, type SeedIssue } from "../seed-types.ts";
import { checkCareRow } from "./care-row.ts";
import type { CareRow } from "./care-types.ts";

/** The `kind` of a care file; a V seed has no `kind` key. */
export const CARE_KIND = "care";

const TOP_KEYS = ["format", "kind", "rows"] as const;

/** The rows of a care file that passed the row rules, and the findings of the file. */
export interface ParsedCareRows {
  readonly rows: readonly CareRow[];
  readonly issues: readonly SeedIssue[];
}

const at = (file: string, row: number, rule: string, message: string): SeedIssue => ({
  file,
  row,
  rule,
  message,
});

/** Rules 2 and 3 over the rows that passed the row rules; `row` keeps the row number of the file. */
function orderRules(file: string, rows: readonly { row: CareRow; index: number }[]): SeedIssue[] {
  const issues: SeedIssue[] = [];
  const first = new Map<string, number>();
  let previous = "";
  for (const { row, index } of rows) {
    const key = nameKey(row.latin);
    if (key < previous) {
      issues.push(
        at(file, index, "sort", `the name key "${key}" is before the key of the row above`),
      );
    }
    previous = key;
    const earlier = first.get(key);
    if (earlier === undefined) first.set(key, index);
    else
      issues.push(
        at(file, index, "duplicate", `the name key "${key}" is the key of row ${earlier}`),
      );
  }
  return issues;
}

/** Parses the content of one care file. A file that is not one JSON object with the three keys has no rows. */
export function parseCareFile(file: string, content: string, today: string): ParsedCareRows {
  return withSeedDocument(file, content, (json, fail) => {
    if (!isRecord(json) || !sameKeys(json, TOP_KEYS)) {
      return fail("format", "the top-level object has the keys format, kind and rows and no other");
    }
    if (json.format !== SEED_FORMAT) return fail("format", `format is ${SEED_FORMAT}`);
    if (json.kind !== CARE_KIND) return fail("format", `kind is "${CARE_KIND}"`);
    if (!Array.isArray(json.rows)) return fail("format", "rows is an array");
    const { valid, issues } = checkedRows(file, json.rows, (raw) => checkCareRow(raw, today));
    issues.push(...orderRules(file, valid));
    const rows: CareRow[] = valid.map((v) => v.row);
    return { rows, issues };
  });
}
