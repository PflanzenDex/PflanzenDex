// Ratchet gate for the UI rules in docs/guides/reference/design-system.md (rule IDs DS-nn).
// quality-ds-baseline.json lists known violations: { rule, file, count }.
// This check fails when
//   DSB-1  a violation exists that is not in the baseline, or its count grew (new code must comply),
//   DSB-2  a baseline entry is stale or its count is higher than reality (fix: delete or lower the entry).
//   DSB-3  the baseline holds an entry for a closed rule (NON_BASELINEABLE_RULES): those rules are
//          hard errors, a violation fails even when an entry for it exists.
// `--write-baseline` creates the file when it does not exist; it never raises or adds entries afterwards.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FILE_RULES, RULES, TOKEN_FILE } from "./check-design-system-rules.mjs";
import { importViolations } from "./check-design-system-imports.mjs";
import { isEntryPoint } from "../../shared/entry-point.mjs";

const WEB = "packages/web";
export const REQUIRED_DEPENDENCIES = [
  "tailwindcss",
  "class-variance-authority",
  "clsx",
  "tailwind-merge",
  "react-hook-form",
  "zod",
];
export const REQUIRED_FILES = ["src/shared/ui", "src/shared/lib/utils.ts"];

function* walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

// A .ts file has no markup: only the import layers are checked there (issue 3128).
const languageOf = (file) => /\.(css|tsx|ts)$/.exec(file)?.[1] ?? null;
const isTest = (file) => /\.test\.[tj]sx?$/.test(file);

// Whole-file rules (DS-31, DS-34, DS-35, DS-36); records the violating lines in `locations`.
function scanFileRules(file, content, add, locations) {
  for (const rule of FILE_RULES.filter((r) => r.applies(file))) {
    for (const line of rule.lines(content, file)) {
      add(rule.id, file);
      const key = `${rule.id}|${file}`;
      locations.set(key, [...(locations.get(key) ?? []), line]);
    }
  }
}

// Line rules and import layers for one file.
function scanLines(file, language, content, add) {
  for (const line of content.split("\n")) {
    const stripped = line.replace(/\/\*.*?\*\//g, "").replace(/\/\/.*$/, "");
    for (const rule of RULES) {
      if (rule.languages.includes(language) && rule.test(stripped, file)) add(rule.id, file);
    }
    if (language !== "css") for (const id of importViolations(file, stripped)) add(id, file);
  }
}

// DS-73: the web package must actually use the design system stack.
function scanStack(webRoot, add) {
  const pkgPath = path.join(webRoot, "package.json");
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, "utf8")) : {};
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const name of REQUIRED_DEPENDENCIES) if (!(name in deps)) add("DS-73", `dependency:${name}`);
  for (const rel of REQUIRED_FILES)
    if (!fs.existsSync(path.join(webRoot, rel))) add("DS-73", `missing:${rel}`);
}

// Count violations per "rule|file" in one web package root; returns Map<string, number>.
// `locations` (optional) collects the 1-based lines of file rule violations per "rule|file".
export function scan(webRoot, locations = new Map()) {
  const counts = new Map();
  const add = (rule, file) =>
    counts.set(`${rule}|${file}`, (counts.get(`${rule}|${file}`) ?? 0) + 1);
  const src = path.join(webRoot, "src");
  for (const full of walk(src)) {
    const language = languageOf(full);
    if (!language || isTest(full)) continue;
    const file = path.relative(src, full).split(path.sep).join("/");
    const content = fs.readFileSync(full, "utf8");
    if (language === "css" && file !== TOKEN_FILE) add("DS-33", file);
    if (language !== "ts") scanFileRules(file, content, add, locations);
    scanLines(file, language, content, add);
  }
  scanStack(webRoot, add);
  return counts;
}

// Rules whose migration is finished: never baselined again (DS-48: raw controls outside shared/ui).
export const NON_BASELINEABLE_RULES = new Set([
  "DS-01",
  "DS-02",
  "DS-07",
  "DS-27",
  "DS-37",
  "DS-42",
  "DS-48",
]);

const keyOf = (e) => `${e.rule}|${e.file}`;

// Compare reality with the baseline; returns a list of problem strings (empty = pass).
export function compare(counts, entries, locations = new Map()) {
  const problems = [];
  const at = (key) => (locations.has(key) ? ` (line ${locations.get(key).join(", ")})` : "");
  for (const e of entries)
    if (NON_BASELINEABLE_RULES.has(e.rule))
      problems.push(`DSB-3 ${e.rule} ${e.file}: ${e.rule} may not be baselined, delete the entry`);
  const baseline = new Map(
    entries.filter((e) => !NON_BASELINEABLE_RULES.has(e.rule)).map((e) => [keyOf(e), e.count]),
  );
  for (const [key, count] of counts) {
    const allowed = baseline.get(key);
    const [rule, file] = key.split("|");
    if (allowed === undefined)
      problems.push(`DSB-1 ${rule} ${file}: ${count} new violation(s), not in baseline${at(key)}`);
    else if (count > allowed)
      problems.push(
        `DSB-1 ${rule} ${file}: ${count} violations, baseline allows ${allowed}${at(key)}`,
      );
  }
  for (const [key, allowed] of baseline) {
    const count = counts.get(key) ?? 0;
    const [rule, file] = key.split("|");
    if (count === 0) problems.push(`DSB-2 ${rule} ${file}: fixed, delete the baseline entry`);
    else if (count < allowed)
      problems.push(`DSB-2 ${rule} ${file}: now ${count}, lower the baseline from ${allowed}`);
  }
  return problems;
}

export function toEntries(counts) {
  return [...counts]
    .map(([key, count]) => {
      const [rule, file] = key.split("|");
      return { rule, file, count };
    })
    .sort(
      (a, b) =>
        a.rule.localeCompare(b.rule, "en", { numeric: true }) || a.file.localeCompare(b.file),
    );
}

function main() {
  const appRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  const baselinePath = path.join(appRoot, "config/gates/baselines/quality-ds-baseline.json");
  const locations = new Map();
  const counts = scan(path.join(appRoot, WEB), locations);
  if (process.argv.includes("--write-baseline")) {
    try {
      // "wx" fails when the file exists: no check-then-write race, and it never overwrites.
      fs.writeFileSync(
        baselinePath,
        `${JSON.stringify({ entries: toEntries(counts) }, null, 2)}\n`,
        {
          flag: "wx",
        },
      );
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      console.error("quality-ds-baseline.json exists; it may only shrink, edit it by hand.");
      process.exit(1);
    }
    console.log(`wrote ${baselinePath} (${counts.size} entries)`);
    return;
  }
  const entries = JSON.parse(fs.readFileSync(baselinePath, "utf8")).entries;
  const problems = compare(counts, entries, locations);
  if (problems.length > 0) {
    console.error(
      "Design system check failed (docs/guides/reference/design-system.md, section 6):",
    );
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log(`Design system check passed (${entries.length} known violations in the baseline).`);
}

if (isEntryPoint(import.meta.url)) main();
