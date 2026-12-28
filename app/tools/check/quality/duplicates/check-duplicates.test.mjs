import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FALLOW_CONFIG } from "../check-crap.mjs";
import { fallowArgs, baseRef, cloneGroups, describe } from "./check-duplicates.mjs";

const limits = { minOccurrences: 3, minTokens: 50, minLines: 5, mode: "exact" };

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
