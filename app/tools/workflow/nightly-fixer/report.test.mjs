// US-QG-02 (issue 2670): the report the fixer agent writes is checked strictly before anything is published.
import test from "node:test";
import assert from "node:assert/strict";
import { findToken, parseReport, ReportError } from "./report.mjs";

const JOBS = ["e2e", "perf"];

function reportText(overrides = {}) {
  return JSON.stringify({
    schema: 1,
    run_id: "77",
    entries: [
      {
        job: "e2e",
        outcome: "flake",
        cause: "shard 3 timed out once",
        log_excerpt: "",
        patch: null,
      },
      {
        job: "perf",
        outcome: "fix",
        cause: "threshold constant moved",
        log_excerpt: "expected 3",
        patch: "patches/perf.diff",
      },
    ],
    ...overrides,
  });
}

function codeOf(text, runId = "77") {
  try {
    parseReport(text, { runId, jobs: JOBS });
    return null;
  } catch (error) {
    assert.ok(error instanceof ReportError, String(error));
    return error.code;
  }
}

test("US-QG-02: a valid report comes back with its entries in camel case", () => {
  const result = parseReport(reportText(), { runId: "77", jobs: JOBS });
  assert.deepEqual(result.entries, [
    {
      job: "e2e",
      outcome: "flake",
      cause: "shard 3 timed out once",
      logExcerpt: "",
      patchPath: null,
    },
    {
      job: "perf",
      outcome: "fix",
      cause: "threshold constant moved",
      logExcerpt: "expected 3",
      patchPath: "patches/perf.diff",
    },
  ]);
});

test("US-QG-02: a report for another run, or with other top-level keys, is refused", () => {
  assert.equal(codeOf(reportText(), "78"), "wrong-run");
  assert.equal(codeOf(reportText({ extra: true })), "invalid-shape");
  assert.equal(codeOf(reportText({ schema: 2 })), "invalid-shape");
  assert.equal(codeOf("not json"), "invalid-json");
});

test("US-QG-02: a job that was not planned, a job twice and a planned job without an entry are refused", () => {
  const entry = (job) => ({ job, outcome: "flake", cause: "c", log_excerpt: "", patch: null });
  assert.equal(codeOf(reportText({ entries: [entry("e2e"), entry("lighthouse")] })), "unknown-job");
  assert.equal(codeOf(reportText({ entries: [entry("e2e"), entry("e2e")] })), "duplicate-job");
  assert.equal(codeOf(reportText({ entries: [entry("e2e")] })), "missing-job");
});

test("US-QG-02: a fix or gate entry needs a patch file, a flake or unfixed entry has none", () => {
  const fixNoPatch = { job: "perf", outcome: "fix", cause: "c", log_excerpt: "", patch: null };
  const flakeWithPatch = {
    job: "e2e",
    outcome: "flake",
    cause: "c",
    log_excerpt: "",
    patch: "patches/e2e.diff",
  };
  assert.equal(codeOf(reportText({ entries: [flakeWithPatch, fixNoPatch] })), "patch-rule");
  const unfixedNoPatch = {
    job: "e2e",
    outcome: "unfixed",
    cause: "c",
    log_excerpt: "",
    patch: null,
  };
  const fixOk = {
    job: "perf",
    outcome: "fix",
    cause: "c",
    log_excerpt: "",
    patch: "patches/perf.diff",
  };
  assert.equal(codeOf(reportText({ entries: [unfixedNoPatch, fixOk] })), null);
});

test("US-QG-02: a patch path that leaves the patches folder is refused", () => {
  const traversal = {
    job: "perf",
    outcome: "gate",
    cause: "c",
    log_excerpt: "",
    patch: "../../Makefile",
  };
  const flake = { job: "e2e", outcome: "flake", cause: "c", log_excerpt: "", patch: null };
  assert.equal(codeOf(reportText({ entries: [flake, traversal] })), "patch-rule");
});

test("US-QG-02: an outcome outside the four known ones is refused", () => {
  const bad = { job: "e2e", outcome: "merge", cause: "c", log_excerpt: "", patch: null };
  const perf = { job: "perf", outcome: "flake", cause: "c", log_excerpt: "", patch: null };
  assert.equal(codeOf(reportText({ entries: [bad, perf] })), "bad-outcome");
});

test("US-QG-02: a cause or a log excerpt over its size limit is refused", () => {
  const long = "x".repeat(2001);
  const flake = { job: "e2e", outcome: "flake", cause: long, log_excerpt: "", patch: null };
  const perf = { job: "perf", outcome: "flake", cause: "c", log_excerpt: "", patch: null };
  assert.equal(codeOf(reportText({ entries: [flake, perf] })), "too-long");
});

test("US-QG-02: a token in the report is refused, so no secret reaches an issue or a pull request", () => {
  const leaked = {
    job: "e2e",
    outcome: "flake",
    cause: "key sk-ant-api03-abc",
    log_excerpt: "",
    patch: null,
  };
  const perf = { job: "perf", outcome: "flake", cause: "c", log_excerpt: "", patch: null };
  assert.equal(codeOf(reportText({ entries: [leaked, perf] })), "token-found");
  assert.equal(findToken("ghs_abcdefghijklmnop"), true);
  assert.equal(findToken("plain log text"), false);
});

test("US-QG-02: every GitHub token prefix and a private key header count as a credential", () => {
  for (const token of [
    "ghs_abcdefghijklmnop",
    "gho_abcdefghijklmnop",
    "ghu_abcdefghijklmnop",
    "ghr_abcdefghijklmnop",
    "ghp_abcdefghijklmnop",
    "github_pat_11ABCDEFG",
    "sk-ant-api03-abc",
  ]) {
    assert.equal(findToken(token), true, token);
  }
  assert.equal(findToken("-----BEGIN OPENSSH PRIVATE KEY-----"), true);
  assert.equal(findToken("-----BEGIN PRIVATE KEY-----"), true);
  assert.equal(findToken("ghx_abcdefghijklmnop"), false);
});

test("US-QG-02: a refused report's message is one line, so agent text cannot start a new log line", () => {
  const bad = {
    job: "e2e",
    outcome: "merge\n::warning::injected",
    cause: "c",
    log_excerpt: "",
    patch: null,
  };
  const perf = { job: "perf", outcome: "flake", cause: "c", log_excerpt: "", patch: null };
  let error = null;
  try {
    parseReport(reportText({ entries: [bad, perf] }), { runId: "77", jobs: JOBS });
  } catch (caught) {
    error = caught;
  }
  assert.ok(error instanceof ReportError);
  assert.equal(error.code, "bad-outcome");
  assert.equal(/[\r\n]/.test(error.message), false);
  assert.match(error.message, /merge\\n::warning::injected/);
  assert.equal(/[\r\n]/.test(new ReportError("x", "a\r\nb").message), false);
});
