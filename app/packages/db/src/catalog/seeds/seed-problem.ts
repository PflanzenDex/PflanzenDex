// The finding type and the small value checks that the row rules and the source rules share (catalog-seed-format.md).
import type { SeedIssue } from "./seed-types.ts";

/** One finding about a row or a source: a rule name and the text the check shows. */
export interface Problem {
  readonly rule: string;
  readonly message: string;
}

/** A row that passed its row rules, with its row number in the file (from 1). */
export interface NumberedRow<R> {
  readonly row: R;
  readonly index: number;
}

/** Every row of a file through its row rules: the rows that passed, and a finding per broken rule of the others. */
export function checkedRows<R>(
  file: string,
  raws: readonly unknown[],
  check: (raw: unknown) => {
    readonly row?: R | null | undefined;
    readonly problems: readonly Problem[];
  },
): { readonly valid: NumberedRow<R>[]; readonly issues: SeedIssue[] } {
  const valid: NumberedRow<R>[] = [];
  const issues: SeedIssue[] = [];
  raws.forEach((raw, index) => {
    const result = check(raw);
    for (const p of result.problems) {
      issues.push({ file, row: index + 1, rule: p.rule, message: p.message });
    }
    if (result.row) valid.push({ row: result.row, index: index + 1 });
  });
  return { valid, issues };
}

export type Loose = Record<string, unknown>;

export const problem = (rule: string, message: string): Problem => ({ rule, message });

export const isRecord = (v: unknown): v is Loose =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const sameKeys = (o: Loose, keys: readonly string[]): boolean =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

export const isText = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length >= 1 && v.length <= max && v === v.trim();

export const isTextList = (v: unknown, max: number): v is string[] =>
  Array.isArray(v) && v.every((x) => isText(x, max));

/** The JSON value of a seed file, or what is wrong with its text: UTF-8 without BOM, one JSON document. */
function seedJson(content: string): { readonly json: unknown } | { readonly wrong: string } {
  if (content.charCodeAt(0) === 0xfeff)
    return { wrong: "the file has a byte order mark (UTF-8 without BOM)" };
  try {
    return { json: JSON.parse(content) as unknown };
  } catch {
    return { wrong: "the file is not one JSON object" };
  }
}

/** A file that could not be read as a whole: no rows, one finding without a row number. */
export interface FailedFile {
  readonly rows: readonly never[];
  readonly issues: readonly SeedIssue[];
}

/** Reads the JSON document of one seed file and hands it to `parse`; `fail` reports a broken top level. */
export function withSeedDocument<T>(
  file: string,
  content: string,
  parse: (json: unknown, fail: (rule: string, message: string) => FailedFile) => T,
): T | FailedFile {
  const fail = (rule: string, message: string): FailedFile => ({
    rows: [],
    issues: [{ file, row: null, rule, message }],
  });
  const read = seedJson(content);
  return "wrong" in read ? fail("format", read.wrong) : parse(read.json, fail);
}
