// Asks the real sources the fixed requests and tells a format change from a source that is only down (US-DEV-03, issue 1672).
// Reads only: it knows no database. The report names fields and kinds, never a value of an answer, because it becomes the
// text of a GitHub issue.
import { commonsTitle } from "@pflanzendex/core";
import type { SourceClient, SourceName } from "@pflanzendex/core";
import { SOURCE_CHECKS, readPath } from "./checks";
import type { Expected, SourceCheck } from "./checks";

export interface Finding {
  readonly source: SourceName;
  readonly check: string;
  /** What is wrong, one sentence part. */
  readonly what: string;
}

export interface DriftResult {
  /** The answer no longer has the form the app reads. */
  readonly changed: readonly Finding[];
  /** The source is down, slow or limits requests: says nothing about the form. */
  readonly unreachable: readonly Finding[];
  /** Not asked, because an earlier answer did not give the key. */
  readonly skipped: readonly string[];
}

/** Codes of the source client for a source that gives no usable answer now (down, slow, too many requests). */
const UNREACHABLE: readonly string[] = [
  "source.unavailable",
  "source.timeout",
  "source.rate_limited",
];

const holds = (value: unknown, expected: Expected): boolean => {
  if (expected === "text") return typeof value === "string" && value.trim() !== "";
  if (expected === "Commons file") return typeof value === "string" && commonsTitle(value) !== null;
  if (expected === "number") return Number.isSafeInteger(value) && Number(value) > 0;
  if (expected === "boolean") return typeof value === "boolean";
  return typeof value === "string" && expected.includes(value);
};

const kindOf = (value: unknown): string => {
  if (value === undefined) return "nothing";
  if (value === null) return "null";
  return Array.isArray(value) ? "a list" : `a value of type ${typeof value}`;
};

const describe = (expected: Expected): string =>
  typeof expected === "string" ? expected : `one of ${expected.join(", ")}`;

/** The fields of one answer that do not hold what the app reads. */
function changedFields(check: SourceCheck, data: unknown): string[] {
  return Object.entries(check.fields).flatMap(([path, expected]) => {
    const value = readPath(data, path);
    if (holds(value, expected)) return [];
    const field = path === "" ? "the whole answer" : `field \`${path}\``;
    return [`${field}: expected ${describe(expected)}, got ${kindOf(value)}`];
  });
}

/** Runs the checks one after the other; the source client throttles, retries and names the app. */
export async function checkSources(
  sources: SourceClient,
  checks: readonly SourceCheck[] = SOURCE_CHECKS,
): Promise<DriftResult> {
  const answers = new Map<string, unknown>();
  const changed: Finding[] = [];
  const unreachable: Finding[] = [];
  const skipped: string[] = [];
  for (const check of checks) {
    const request = check.request(answers);
    if (request === null) {
      skipped.push(check.name);
      continue;
    }
    const finding = (what: string): Finding => ({
      source: request.source,
      check: check.name,
      what,
    });
    const result = await sources.get(request);
    if (!result.ok) {
      const { code } = result.error;
      (UNREACHABLE.includes(code) ? unreachable : changed).push(finding(`\`${code}\``));
    } else if (result.value.kind === "not_found") {
      changed.push(finding("the address answers with not found (404)"));
    } else {
      answers.set(check.name, result.value.data);
      changed.push(...changedFields(check, result.value.data).map(finding));
    }
  }
  return { changed, unreachable, skipped };
}

export const CHANGED_HEADING = "## Format changes";
export const UNREACHABLE_HEADING = "## Not reachable";

const lines = (findings: readonly Finding[]) =>
  findings.map((f) => `- **${f.source}**, ${f.check}: ${f.what}`);

/** The report as Markdown. The workflow reads the two headings; a clean run has neither. */
export function renderReport({ changed, unreachable, skipped }: DriftResult): string {
  const out: string[] = [];
  if (changed.length > 0) out.push(CHANGED_HEADING, "", ...lines(changed), "");
  if (unreachable.length > 0)
    out.push(
      UNREACHABLE_HEADING,
      "",
      "Down, slow or limiting requests. This says nothing about the format.",
      "",
      ...lines(unreachable),
      "",
    );
  if (skipped.length > 0)
    out.push(`Not asked, because an earlier answer was missing: ${skipped.join(", ")}.`, "");
  if (out.length === 0) out.push("All sources answer in the form the app reads.", "");
  return out.join("\n");
}
