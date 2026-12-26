// The nightly report of the browser specs (US-QG-06, issue 2289; shards US-QG-02): this run's Playwright JSON reports, one per shard,
// against the previous nightly's, as Markdown. `node compare.mjs --current-dir <dir> [--current-total <n>] [--previous-dir <dir>]
// [--commits <file>]` reads `e2e-report-<i>-of-<n>` (and the old `e2e-report`) and prints the comment, or nothing. Plain Node.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The results of one artifact folder: the Playwright JSON reporter writes test-results/results.json (playwright.config.ts). */
const RESULTS = join("test-results", "results.json");
const SHARDED = /^e2e-report-(\d+)-of-(\d+)$/;

/** The shard of an artifact folder: `e2e-report-<i>-of-<n>` is shard i of n, the old `e2e-report` is shard 1 of 1, else null. */
function shardOf(name) {
  if (name === "e2e-report") return { shard: 1, total: 1 };
  const match = SHARDED.exec(name);
  return match ? { shard: Number(match[1]), total: Number(match[2]) } : null;
}

/** A spec file is red when one of its tests ends unexpected (failed after its retries); a flaky test passed on a retry, so it is green. */
export function outcomesOf(report) {
  const outcomes = new Map();
  const visit = (suite, file) => {
    const here = suite.file || file;
    for (const spec of suite.specs ?? []) {
      const specFile = spec.file || here;
      for (const test of spec.tests ?? []) {
        if (test.status === "skipped") continue;
        if (test.status === "unexpected") outcomes.set(specFile, "red");
        else if (outcomes.get(specFile) !== "red") outcomes.set(specFile, "green");
      }
    }
    for (const child of suite.suites ?? []) visit(child, here);
  };
  for (const suite of report.suites ?? []) visit(suite, "");
  return outcomes;
}

/** The pull requests of the squash merges in these commit subjects, in order: `... (#3255)` names 3255. */
export function mergedPulls(subjects) {
  const matches = subjects.map((subject) => /\(#(\d+)\)\s*$/.exec(subject));
  return matches.filter(Boolean).map((match) => Number(match[1]));
}

/** A run of the e2e job: `total` shards, and the report of each shard by its number (null: no result). A bare report is one shard of one. */
export function runOf(value) {
  if (value === null || value === undefined) return null;
  if (value.shards instanceof Map) return value;
  return { total: 1, shards: new Map([[1, value]]) };
}

/** The outcomes of a run over all its shards (red beats green), and the shards without an executed test (missing, named `i/n`). */
export function outcomesOfRun(run) {
  const outcomes = new Map();
  const missing = [];
  for (let shard = 1; shard <= run.total; shard++) {
    const found = outcomesOf(run.shards.get(shard) ?? { suites: [] });
    if (found.size === 0) {
      missing.push(`${shard}/${run.total}`);
      continue;
    }
    for (const [file, outcome] of found)
      if (outcome === "red" || !outcomes.has(file)) outcomes.set(file, outcome);
  }
  return { outcomes, missing };
}

/** Sorts the specs of this run into the lists of `result`; `before` is the previous outcomes, or null when there is none. */
function classify(now, before, result) {
  for (const [file, outcome] of now) {
    if (outcome !== "red") {
      if (before?.get(file) === "red") result.greenAgain.push(file);
      continue;
    }
    if (before === null || !before.has(file)) result.unknown.push(file);
    else if (before.get(file) === "red") result.stillFails.push(file);
    else result.firstTime.push(file);
  }
}

/**
 * This run against the previous nightly. A shard without an executed test is missing, its specs not green; a red spec of the
 * previous nightly that does not run now is unknown, never green again.
 */
export function compareRuns({ current, previous, commits }) {
  const result = {
    firstTime: [],
    stillFails: [],
    greenAgain: [],
    unknown: [],
    merged: mergedPulls(commits),
    missingShards: [],
    currentMissing: false,
  };
  const currentRun = runOf(current);
  const now =
    currentRun === null ? { outcomes: new Map(), missing: [] } : outcomesOfRun(currentRun);
  result.missingShards = now.missing;
  result.currentMissing = now.outcomes.size === 0;
  if (result.currentMissing) return result;
  const previousRun = runOf(previous);
  const past = previousRun === null ? new Map() : outcomesOfRun(previousRun).outcomes;
  const before = past.size === 0 ? null : past;
  classify(now.outcomes, before, result);
  for (const [file, outcome] of before ?? [])
    if (outcome === "red" && !now.outcomes.has(file)) result.unknown.push(file);
  for (const list of Object.values(result)) if (Array.isArray(list)) list.sort();
  return result;
}

/** The comment text, or null when nothing is red, nothing turned green again and no shard is missing. */
export function render(result) {
  const lines = [];
  const section = (title, files) => {
    if (files.length > 0) lines.push(`**${title}**`, ...files.map((file) => `- \`${file}\``), "");
  };
  if (result.currentMissing)
    lines.push(
      "No result of this run: the Playwright report is missing or holds no executed test.",
      "",
    );
  else
    for (const shard of result.missingShards)
      lines.push(
        `No result of shard ${shard}: its report is missing or holds no executed test, so its specs are unknown.`,
        "",
      );
  section("Fails for the first time", result.firstTime);
  section("Still fails", result.stillFails);
  section("Green again", result.greenAgain);
  section("Unknown (no previous result for these specs, or not run here)", result.unknown);
  if (result.merged.length > 0)
    lines.push(
      `Merged since the previous nightly: ${result.merged.map((n) => `#${n}`).join(", ")}.`,
      "",
    );
  const listed = [
    result.missingShards,
    result.firstTime,
    result.stillFails,
    result.greenAgain,
    result.unknown,
  ].flat();
  const nothing = !result.currentMissing && listed.length === 0;
  return nothing ? null : lines.join("\n").trimEnd() + "\n";
}

/** The run of an artifact folder: one report per shard that uploaded; the total is the n of the names, else `fallbackTotal`. */
export function readRun(dir, fallbackTotal = null) {
  if (fallbackTotal !== null && !(Number.isInteger(fallbackTotal) && fallbackTotal > 0))
    throw new Error(
      `compare: --current-total takes a whole number of shards, got ${fallbackTotal}`,
    );
  const names = existsSync(dir) ? readdirSync(dir) : [];
  let total = fallbackTotal;
  const found = new Map();
  for (const name of names) {
    const shard = shardOf(name);
    if (shard === null) continue;
    total = shard.total;
    found.set(shard.shard, readJson(join(dir, name, RESULTS)));
  }
  if (total === null) return null;
  const shards = new Map();
  for (let shard = 1; shard <= total; shard++) shards.set(shard, found.get(shard) ?? null);
  return { total, shards };
}

function argument(argv, name) {
  const index = argv.indexOf(name);
  return index === -1 ? null : (argv[index + 1] ?? null);
}

function readJson(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

function main(argv) {
  const commitsFile = argument(argv, "--commits");
  const commits =
    commitsFile && existsSync(commitsFile)
      ? readFileSync(commitsFile, "utf8").split("\n").filter(Boolean)
      : [];
  const currentDir = argument(argv, "--current-dir");
  const currentTotal = argument(argv, "--current-total");
  const previousDir = argument(argv, "--previous-dir");
  const result = compareRuns({
    current:
      currentDir === null
        ? null
        : readRun(currentDir, currentTotal === null ? null : Number(currentTotal)),
    previous: previousDir === null ? null : readRun(previousDir, null),
    commits,
  });
  const text = render(result);
  if (text !== null) process.stdout.write(text);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  process.exitCode = main(process.argv.slice(2));
