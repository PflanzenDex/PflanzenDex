import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FALLOW_CONFIG } from "../check-crap.mjs";
import {
  appPackage,
  baseRef,
  cloneGroups,
  describe,
  fallowArgs,
  forbiddenGroups,
  isForbiddenPair,
} from "./check-duplicates.mjs";

const limits = { minOccurrences: 3, minTokens: 50, minLines: 5, mode: "exact" };

const configured = JSON.parse(
  fs.readFileSync(new URL("../../../../config/gates/quality-limits.json", import.meta.url), "utf8"),
).duplicates;

const group = (lines, ...files) => ({
  line_count: lines,
  instances: files.map((file) => ({ file, start_line: 1, end_line: lines })),
});

test("QG-K4, issue 3396: two copies in core, api or db are forbidden from the minimum size on", () => {
  const { pairs, minLines } = configured;
  const core = "packages/core/src/care/a.ts";
  assert.equal(isForbiddenPair(group(minLines, core, "packages/core/src/swap/b.ts"), pairs), true);
  assert.equal(isForbiddenPair(group(minLines, core, "packages/db/src/b.ts"), pairs), true);
  assert.equal(isForbiddenPair(group(minLines, "packages/api/src/a.ts", core), pairs), true);
  assert.equal(isForbiddenPair(group(minLines, core, core), pairs), true);
});

test("QG-K4, issue 3396: a pair with a copy in web is forbidden from 10 lines on", () => {
  const { pairs } = configured;
  const web = "packages/web/src/light/a.tsx";
  for (const other of ["packages/web/src/care/b.tsx", "packages/core/src/b.ts"]) {
    assert.equal(isForbiddenPair(group(10, web, other), pairs), true);
    assert.equal(isForbiddenPair(group(9, web, other), pairs), false);
  }
});

test("QG-K4, issue 3396: tests, stories, test helpers and tooling are no app code", () => {
  const support = [
    "packages/core/src/care/shared/test-helpers.ts",
    "packages/core/src/equipment/record/pot/test-helpers-world.ts",
    "packages/core/src/account/profile-test-helpers.ts",
    "packages/db/src/erasure-catalog-fixtures.ts",
    "packages/db/src/fixtures-named-species.ts",
    "packages/web/src/app/stories/data/today-data.ts",
    "packages/web/src/shared/testing/fact-rows.ts",
    "packages/web/src/shared/testing/focus-ring/focus-ring.play.ts",
    "packages/web/src/light/a.stories.tsx",
    "packages/api/perf/load/measure.ts",
    "packages/e2e/support/steps.ts",
    "tools/check/quality/check-crap.mjs",
  ];
  for (const file of support) {
    assert.equal(appPackage(file), null, file);
    const pair = group(40, file, "packages/core/src/care/a.ts");
    assert.equal(isForbiddenPair(pair, configured.pairs), false, file);
  }
  // Names that only contain such a word stay app code.
  assert.equal(appPackage("packages/core/src/care/treatments/treatment-history.ts"), "core");
  assert.equal(appPackage("packages/web/src/shared/display/latest.tsx"), "web");
});

test("QG-K4, issue 3396: groups with many copies always count, a group found by both runs counts once", () => {
  const triple = group(5, "tools/a.mjs", "tools/b.mjs", "tools/c.mjs");
  const both = group(6, ...["a", "b", "c"].map((name) => `packages/core/src/${name}.ts`));
  const pair = group(5, "packages/core/src/a.ts", "packages/api/src/b.ts");
  const allowed = group(5, "tools/a.mjs", "tools/b.mjs");
  assert.deepEqual(forbiddenGroups([triple, both], [both, pair, allowed], configured.pairs), [
    triple,
    both,
    pair,
  ]);
});

test("QG-K4: thresholds from the config reach fallow", () => {
  const a = fallowArgs(limits, ["--quiet"]);
  assert.deepEqual(a.slice(0, 2), ["fallow", "duplication"]);
  // Issue 3136: without the configuration fallow skips source folders named build or coverage.
  assert.equal(a[a.indexOf("--config") + 1], "config/gates/fallow.json");
  assert.equal(a[a.indexOf("--min-occurrences") + 1], "3");
  assert.equal(a[a.indexOf("--mode") + 1], "exact");
  assert.equal(a.at(-1), "--quiet");
});

test("QG-K4: base is the override, the PR base or origin/dev", () => {
  assert.equal(baseRef({ DUPLICATES_BASE: "x" }), "x");
  assert.equal(baseRef({ GITHUB_BASE_REF: "main" }), "origin/main");
  assert.equal(baseRef({}), "origin/dev");
});

test("QG-K4: clone groups are read from the JSON report", () => {
  const g = { line_count: 9, instances: [{ file: "a.ts", start_line: 1, end_line: 9 }] };
  const findings = [
    { rule: "code-duplication", details: g },
    { rule: "stale-suppression", details: {} },
  ];
  assert.deepEqual(cloneGroups(JSON.stringify({ findings })), [g]);
  assert.deepEqual(cloneGroups(JSON.stringify({ findings: [] })), []);
  assert.deepEqual(describe([g]), ["  9 lines x1: a.ts:1-9"]);
});

test("QG-K4, issue 3390: a report of another shape fails instead of passing as free of clones", () => {
  assert.throws(() => cloneGroups("{}"), /no list `findings`/);
  assert.throws(() => cloneGroups(JSON.stringify({ clone_groups: [] })), /no list `findings`/);
});

test("QG-K4, issue 3390: fallow finds a block with three copies, also in stories and test helpers", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "duplicates-"));
  try {
    const block = Array.from({ length: 12 }, (_, i) => `  total += input.value${i} * ${i + 2};`);
    const source = `export function sum(input) {\n  let total = 0;\n${block.join("\n")}\n  return total;\n}\n`;
    const files = ["a.js", "b.stories.js", "test-helpers.js"];
    for (const file of files) fs.writeFileSync(path.join(dir, file), source);
    fs.writeFileSync(path.join(dir, "c.test.js"), source);
    fs.writeFileSync(path.join(dir, "package.json"), '{ "name": "x", "private": true }');
    const app = fileURLToPath(new URL("../../../../", import.meta.url));
    const args = fallowArgs(limits, ["--format", "json", "--no-fragments", "--quiet"]).slice(1);
    args[args.indexOf("--config") + 1] = path.join(app, FALLOW_CONFIG);
    const run = spawnSync(path.join(app, "node_modules/.bin/fallow"), args, {
      cwd: dir,
      encoding: "utf8",
    });
    const groups = cloneGroups(run.stdout);
    assert.equal(run.status, 0);
    assert.deepEqual(
      groups.map((g) => g.instances.map((i) => i.file).sort()),
      [files],
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
