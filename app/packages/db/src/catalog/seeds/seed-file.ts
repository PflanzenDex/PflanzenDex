// The top-level object of a seed file (catalog-seed-format.md, "Top-level object"), then every row through seed-row.ts.
import { checkedRows, withSeedDocument } from "./seed-problem.ts";
import { checkRow } from "./seed-row.ts";
import { SEED_FORMAT, type SeedIssue, type SeedRow } from "./seed-types.ts";

/** The rows that passed the row rules, and the findings of the rest. */
export interface ParsedRows {
  readonly rows: readonly SeedRow[];
  readonly issues: readonly SeedIssue[];
}

/** Parses the content of one seed file. A file that is not one JSON object with `format` and `rows` has no rows. */
export function parseSeedFile(file: string, content: string, today: string): ParsedRows {
  return withSeedDocument(file, content, (json, fail) => {
    if (typeof json !== "object" || json === null || Array.isArray(json)) {
      return fail("format", "the top-level value is an object");
    }
    const keys = Object.keys(json);
    if (keys.length !== 2 || !("format" in json) || !("rows" in json)) {
      return fail("format", "the top-level object has the keys format and rows and no other");
    }
    if (json.format !== SEED_FORMAT) return fail("format", `format is ${SEED_FORMAT}`);
    if (!Array.isArray(json.rows)) return fail("format", "rows is an array");
    const { valid, issues } = checkedRows(file, json.rows, (raw) => checkRow(raw, today));
    const rows: SeedRow[] = valid.map((v) => v.row);
    return { rows, issues };
  });
}
