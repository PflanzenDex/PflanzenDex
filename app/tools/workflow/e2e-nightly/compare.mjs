// The nightly report of the browser specs (US-QG-06, issue 2289): this run's Playwright JSON report against the previous nightly's,
// as Markdown for the issue comment. `node compare.mjs --current <results.json> [--previous <results.json>] [--commits <file>]`
// prints the comment, or nothing when no spec is red and none turned green again. Plain Node, no network.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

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
  return subjects.flatMap((subject) => {
    const match = /\(#(\d+)\)\s*$/.exec(subject);
    return match ? [Number(match[1])] : [];
  });
}

/** This run against the previous nightly: the specs by what changed. A report with no executed test (a setup failure) is missing, and so is a previous one; a missing previous result makes every red spec unknown. */
export function compareRuns({ current, previous, commits }) {
  const result = {
    firstTime: [],
    stillFails: [],
    greenAgain: [],
    unknown: [],
    merged: mergedPulls(commits),
  };
  const now = current === null ? new Map() : outcomesOf(current);
  result.currentMissing = now.size === 0;
  if (result.currentMissing) return result;
  const past = previous === null ? new Map() : outcomesOf(previous);
  const before = past.size === 0 ? null : past;
  for (const [file, outcome] of now) {
    if (outcome !== "red") {
      if (before?.get(file) === "red") result.greenAgain.push(file);
      continue;
    }
    if (before === null || !before.has(file)) result.unknown.push(file);
    else if (before.get(file) === "red") result.stillFails.push(file);
    else result.firstTime.push(file);
  }
  for (const list of Object.values(result)) if (Array.isArray(list)) list.sort();
  return result;
}

/** The comment text, or null when nothing is red, nothing turned green again and no result is missing. */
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
  section("Fails for the first time", result.firstTime);
  section("Still fails", result.stillFails);
  section("Green again", result.greenAgain);
  section("Unknown (no previous result for these specs)", result.unknown);
  if (result.merged.length > 0)
    lines.push(
      `Merged since the previous nightly: ${result.merged.map((n) => `#${n}`).join(", ")}.`,
      "",
    );
  const nothing =
    !result.currentMissing &&
    result.firstTime.length +
      result.stillFails.length +
      result.greenAgain.length +
      result.unknown.length ===
      0;
  return nothing ? null : lines.join("\n").trimEnd() + "\n";
}

function argument(argv, name) {
  const index = argv.indexOf(name);
  return index === -1 ? null : (argv[index + 1] ?? null);
}

function readJson(path) {
  return path && existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

function main(argv) {
  const commitsFile = argument(argv, "--commits");
  const commits =
    commitsFile && existsSync(commitsFile)
      ? readFileSync(commitsFile, "utf8").split("\n").filter(Boolean)
      : [];
  const result = compareRuns({
    current: readJson(argument(argv, "--current")),
    previous: readJson(argument(argv, "--previous")),
    commits,
  });
  const text = render(result);
  if (text !== null) process.stdout.write(text);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  process.exitCode = main(process.argv.slice(2));
