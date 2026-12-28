import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  FALLOW_CONFIG,
  MAX_CRAP,
  readHealth,
  readMaxCrap,
  mergeCoverage,
  fallowArgs,
  findOffenders,
  maxCrap,
  formatOffender,
  resolveBase,
  inUnmeasured,
  withoutUnmeasured,
} from "./check-crap.mjs";

const finding = (crap, extra = {}) => ({
  path: "a.ts",
  name: "f",
  line: 3,
  cyclomatic: 10,
  crap,
  coverage_source: "istanbul",
  coverage_pct: 40,
  ...extra,
});

test("a function exactly at the threshold passes, above it fails", () => {
  const r = { findings: [finding(MAX_CRAP), finding(MAX_CRAP + 0.1), finding(10)] };
  assert.deepEqual(
    findOffenders(r).map((f) => f.crap),
    [MAX_CRAP + 0.1],
  );
});

test("offenders are sorted worst first; empty report has no offenders", () => {
  const r = { findings: [finding(500), finding(900)] };
  assert.deepEqual(
    findOffenders(r).map((f) => f.crap),
    [900, 500],
  );
  assert.deepEqual(findOffenders({}), []);
});

test("a complex function without tests fails, the same one with full coverage passes", () => {
  const crap = (cc, cov) => cc ** 2 * (1 - cov) ** 3 + cc;
  assert.ok(crap(21, 0) > MAX_CRAP);
  assert.ok(crap(21, 1) <= MAX_CRAP);
});

test("QG-K3, issue 3396: without a test, complexity 10 is the highest that passes", () => {
  const untested = (cc) => finding(cc ** 2 + cc, { coverage_pct: 0 });
  assert.deepEqual(findOffenders({ findings: [untested(10)] }), []);
  assert.equal(findOffenders({ findings: [untested(11)] }).length, 1);
});

test("QG-K3, issue 3390: the values come from `details`; a report of another shape fails instead of passing", () => {
  const raw = { findings: [{ rule: "high-crap-score", details: finding(500) }] };
  assert.deepEqual(readHealth(raw).findings, [finding(500)]);
  assert.deepEqual(readHealth({ findings: [] }).findings, []);
  assert.throws(() => readHealth({}), /no list `findings`/);
  assert.throws(() => readHealth({ findings: [finding(500)] }), /no `details.crap`/);
});

test("maxCrap handles empty and filled reports", () => {
  assert.equal(maxCrap({ findings: [] }), 0);
  assert.equal(maxCrap({ findings: [finding(12), finding(40)] }), 40);
});

test("mergeCoverage unions maps of different packages", () => {
  assert.deepEqual(mergeCoverage([{ "/x/a.ts": 1 }, { "/x/b.ts": 2 }]), {
    "/x/a.ts": 1,
    "/x/b.ts": 2,
  });
});

test("fallowArgs adds coverage and diff scope only when given", () => {
  const plain = fallowArgs({});
  assert.ok(!plain.includes("--coverage") && !plain.includes("--changed-since"));
  const full = fallowArgs({ coverageDir: "/tmp/c", base: "origin/dev" });
  assert.equal(full[full.indexOf("--coverage") + 1], "/tmp/c");
  assert.equal(full[full.indexOf("--changed-since") + 1], "origin/dev");
});

test("US-QG-08, issue 3136: fallow reads every source file in a folder named build or coverage", () => {
  assert.equal(fallowArgs({})[fallowArgs({}).indexOf("--config") + 1], FALLOW_CONFIG);
  const cwd = fileURLToPath(new URL("../../../", import.meta.url));
  const run = (command, args) => execFileSync(command, args, { cwd, encoding: "utf8" });
  const inSkippedName = (file) => /(^|\/)(build|coverage)\/.*\.(ts|tsx|mjs|js)$/.test(file);
  const tracked = run("git", ["ls-files", "packages", "tools"]).split("\n").filter(inSkippedName);
  const listed = JSON.parse(
    run("pnpm", [
      ...["exec", "fallow", "project", "info", "--files", "--format", "json", "--quiet"],
      ...["--config", FALLOW_CONFIG],
    ]),
  ).files.filter(inSkippedName);
  assert.ok(tracked.some((file) => file.includes("/build/")));
  assert.ok(tracked.some((file) => file.includes("/coverage/")));
  // Equal in both directions: no source file is skipped, and no generated report is read.
  assert.deepEqual(listed.sort(), tracked.sort());
});

test("formatOffender says whether coverage data was missing", () => {
  assert.match(formatOffender(finding(500)), /coverage 40%/);
  assert.match(formatOffender(finding(500, { coverage_source: "estimated" })), /no coverage data/);
});

test("resolveBase prefers the PR base branch, falls back to dev, and to null if absent", () => {
  assert.equal(
    resolveBase({ GITHUB_BASE_REF: "main" }, () => true),
    "origin/main",
  );
  assert.equal(
    resolveBase({}, () => true),
    "origin/dev",
  );
  assert.equal(
    resolveBase({}, () => false),
    null,
  );
});

test("the threshold is read from quality-limits.json", () => {
  assert.equal(typeof MAX_CRAP, "number");
  const file = new URL("../../../config/gates/quality-limits.json", import.meta.url);
  assert.equal(readMaxCrap(file), MAX_CRAP);
});

test("US-QG-02: a package named as unmeasured is left out of the findings, the others are still judged", () => {
  const report = {
    findings: [
      finding(500, { path: "app/packages/web/src/a.tsx" }),
      finding(500, { path: "app/packages/api/src/a.ts" }),
    ],
  };
  assert.equal(withoutUnmeasured(report, []), report);
  const judged = withoutUnmeasured(report, ["web"]);
  assert.deepEqual(
    judged.findings.map((f) => f.path),
    ["app/packages/api/src/a.ts"],
  );
  assert.equal(findOffenders(judged).length, 1);
});

test("US-QG-02: a file lies in a package by its path segments, relative or absolute; a similar name does not match", () => {
  assert.equal(inUnmeasured("packages/web/src/a.tsx", ["web"]), true);
  assert.equal(inUnmeasured("/work/app/packages/web/src/a.tsx", ["web"]), true);
  assert.equal(inUnmeasured("app/packages/webx/src/a.ts", ["web"]), false);
  assert.equal(inUnmeasured("app/tools/packages-web/x.mjs", ["web"]), false);
  assert.equal(inUnmeasured("app/packages/api/src/a.ts", ["web"]), false);
});
