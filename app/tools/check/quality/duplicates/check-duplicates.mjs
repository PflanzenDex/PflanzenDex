// Duplicate detection (QG-K4) with Fallow `duplication`. Thresholds live once in quality-limits.json ("duplicates", FR-QG-18).
// The whole project is only reported (informational), the diff against the base is blocking (B on diff): a clone group that
// touches a file changed since the base fails the check when it has at least `minOccurrences` copies, or when two copies
// lie in the app code named by a rule in `pairs` (issue 3396).
// Base: DUPLICATES_BASE, else origin/$GITHUB_BASE_REF (CI pull request), else origin/dev.
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { isEntryPoint } from "../../shared/entry-point.mjs";
import { FALLOW_CONFIG } from "../check-crap.mjs";

export function fallowArgs(limits, extra = []) {
  return [
    "fallow",
    "duplication",
    "--config",
    FALLOW_CONFIG,
    "--min-occurrences",
    String(limits.minOccurrences),
    "--min-tokens",
    String(limits.minTokens),
    "--min-lines",
    String(limits.minLines),
    "--mode",
    limits.mode,
    ...extra,
  ];
}

export function baseRef(env) {
  if (env.DUPLICATES_BASE) return env.DUPLICATES_BASE;
  return `origin/${env.GITHUB_BASE_REF || "dev"}`;
}

// Fallow's exit code does not reflect clone groups, so the verdict comes from the JSON report. A report of another
// shape throws: read as "no clones", it would pass the gate without a check (issue 3390).
export function cloneGroups(json) {
  const { findings } = JSON.parse(json);
  if (!Array.isArray(findings)) throw new Error("the fallow report has no list `findings`");
  return findings.filter((f) => f.rule === "code-duplication").map((f) => f.details);
}

export function describe(groups) {
  return groups.map(
    (g) =>
      `  ${g.line_count} lines x${g.instances.length}: ` +
      g.instances.map((i) => `${i.file}:${i.start_line}-${i.end_line}`).join(", "),
  );
}

const SUPPORT_FOLDER = /\/(testing|tests|stories|fixtures)\//;
const SUPPORT_NAME = /(^|[.-])(test|fixtures|stories|play)([.-]|$)/;

/** The package whose app code holds the file; null for tests, stories, test helpers, tooling and end-to-end tests. */
export function appPackage(file) {
  const found = /^packages\/([^/]+)\/src\//.exec(file);
  if (!found || SUPPORT_FOLDER.test(file) || SUPPORT_NAME.test(file.split("/").at(-1))) return null;
  return found[1];
}

/** Whether a rule of `pairs` forbids the group: two copies in the packages of the rule, long enough for it. */
export function isForbiddenPair(group, pairs) {
  const packages = group.instances.map((i) => appPackage(i.file));
  return pairs.some(
    (rule) =>
      group.line_count >= rule.minLines &&
      packages.filter((name) => rule.packages.includes(name)).length >= 2,
  );
}

/** The groups that break the rules: every group with many copies, then the forbidden pairs that are not among them. */
export function forbiddenGroups(many, two, pairs) {
  const place = (group) => describe([group])[0];
  const known = new Set(many.map(place));
  return [...many, ...two.filter((g) => isForbiddenPair(g, pairs) && !known.has(place(g)))];
}

function runFallow(limits, extra) {
  const args = fallowArgs(limits, ["--format", "json", "--no-fragments", "--quiet", ...extra]);
  const run = spawnSync("pnpm", ["exec", ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) {
    console.error(`QG-K4: fallow failed\n${run.stderr}`);
    process.exit(2);
  }
  return cloneGroups(run.stdout);
}

/** Two runs: a run from two copies on could join copies differently, so it never replaces the run from `minOccurrences`. */
function measure(limits, extra) {
  const many = runFallow(limits, extra);
  const two = runFallow({ ...limits, minOccurrences: 2 }, extra);
  return forbiddenGroups(many, two, limits.pairs);
}

if (isEntryPoint(import.meta.url)) {
  const limits = JSON.parse(
    fs.readFileSync(
      new URL("../../../../config/gates/quality-limits.json", import.meta.url),
      "utf8",
    ),
  ).duplicates;
  const base = baseRef(process.env);
  if (spawnSync("git", ["rev-parse", "--verify", "--quiet", base]).status !== 0) {
    console.error(`QG-K4: base ${base} not found; fetch it or set DUPLICATES_BASE.`);
    process.exit(2);
  }
  const whole = measure(limits, []);
  console.log(`QG-K4 whole project (report only): ${whole.length} clone group(s)`);
  console.log(describe(whole).join("\n"));
  const changed = measure(limits, ["--changed-since", base]);
  console.log(`QG-K4 changed since ${base} (blocking): ${changed.length} clone group(s)`);
  if (changed.length > 0) {
    console.error(describe(changed).join("\n"));
    console.error(
      `QG-K4: duplicated code in changed files (${limits.minOccurrences} copies, or 2 in app code). Extract it.`,
    );
    process.exit(1);
  }
}
