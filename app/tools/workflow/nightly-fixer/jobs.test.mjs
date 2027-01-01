// US-QG-02 (issue 2670): the nightly fixer picks the failed jobs of a nightly run and skips the ones that
// already have an open issue from the fixer.
import test from "node:test";
import assert from "node:assert/strict";
import {
  applyDerivedRules,
  buildPlan,
  checkRun,
  classifyJobName,
  isAppAuthor,
  markerLines,
  markerOf,
  NIGHTLY_WORKFLOW_PATH,
  normaliseLogin,
  planFixes,
  selectFailures,
} from "./jobs.mjs";

const BOT = "pflanzendex-agent[bot]";
const PAIR = (job, run) => markerLines(job, run).join("\n");

test("US-QG-02: a matrix job name maps to the job id of nightly.yml", () => {
  assert.deepEqual(classifyJobName("suite (base)"), { kind: "fixable", id: "suite" });
  assert.deepEqual(classifyJobName("e2e shard 3"), { kind: "fixable", id: "e2e" });
  assert.deepEqual(classifyJobName("a11y shard 2"), { kind: "fixable", id: "a11y-shard" });
  assert.deepEqual(classifyJobName("lighthouse-signed"), {
    kind: "fixable",
    id: "lighthouse-signed",
  });
});

test("US-QG-02: the report jobs and the comparison never start a fix, an unknown name is reported", () => {
  assert.equal(classifyJobName("report").kind, "ignored");
  assert.equal(classifyJobName("nightly-a11y-report").kind, "ignored");
  assert.equal(classifyJobName("e2e-compare").kind, "ignored");
  assert.equal(classifyJobName("brand new job").kind, "unknown");
});

test("US-QG-02: a cancelled or timed-out job counts as a failure, a skipped or green one does not", () => {
  const out = selectFailures([
    { id: 1, name: "e2e shard 1", conclusion: "cancelled" },
    { id: 2, name: "lighthouse", conclusion: "timed_out" },
    { id: 3, name: "perf", conclusion: "success" },
    { id: 4, name: "image-scan", conclusion: "skipped" },
  ]);
  assert.deepEqual(out, { failed: ["lighthouse", "e2e"], unknown: [] });
});

test("US-QG-02: an unknown failing job is returned, so the plan can fail loudly", () => {
  assert.deepEqual(selectFailures([{ id: 9, name: "new thing", conclusion: "failure" }]), {
    failed: [],
    unknown: ["new thing"],
  });
});

test("US-QG-02: a failed coverage job is not a job of its own when the suite failed", () => {
  assert.deepEqual(applyDerivedRules(["coverage", "suite"]), ["suite"]);
  assert.deepEqual(applyDerivedRules(["coverage"]), ["coverage"]);
});

test("US-QG-02: nightly-a11y is derived from the a11y shards and the conformance job", () => {
  assert.deepEqual(applyDerivedRules(["nightly-a11y", "a11y-shard"]), ["a11y-shard"]);
  assert.deepEqual(applyDerivedRules(["nightly-a11y", "a11y-conformance"]), ["a11y-conformance"]);
  assert.deepEqual(applyDerivedRules(["nightly-a11y"]), ["nightly-a11y"]);
});

test("US-QG-02: a job with an open issue of the fixer carrying its two marker lines at the end is skipped", () => {
  const issues = [{ number: 10, author: BOT, body: `text\n${PAIR("e2e", 77)}\n` }];
  const plan = planFixes({ failed: ["e2e", "perf"], issues, author: BOT });
  assert.deepEqual(plan.fix, ["perf"]);
  assert.deepEqual(plan.skipped, [{ job: "e2e", issue: 10 }]);
});

test("US-QG-02: a failed job whose fix issue of the same run is still open gets no second fix from a dispatch of that run", () => {
  const repo = "PflanzenDex/PflanzenDex";
  const run = {
    id: 77,
    head_sha: "abc123",
    path: NIGHTLY_WORKFLOW_PATH,
    head_branch: "dev",
    conclusion: "failure",
    repository: { full_name: repo },
    head_repository: { full_name: repo },
  };
  const openIssues = [
    { number: 10, author: BOT, state: "OPEN", body: `text\n${PAIR("e2e", 77)}\n` },
  ];
  const plan = buildPlan({
    run,
    jobs: [{ id: 1, name: "e2e", conclusion: "failure" }],
    openIssues,
    repo,
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.fix, []);
  assert.deepEqual(plan.skipped, [{ job: "e2e", issue: 10 }]);
});

test("US-QG-02: an issue by another author does not block a fix", () => {
  const issues = [{ number: 11, author: "someone-else", body: markerLines("e2e", 70)[0] }];
  assert.deepEqual(planFixes({ failed: ["e2e"], issues, author: BOT }), {
    fix: ["e2e"],
    skipped: [],
  });
});

test("US-QG-02: a person whose login is the App's bare name is not the bot, for an issue", () => {
  assert.equal(isAppAuthor({ is_bot: true, login: "app/pflanzendex-agent" }, BOT), true);
  assert.equal(isAppAuthor(BOT, BOT), true);
  assert.equal(isAppAuthor({ login: "pflanzendex-agent" }, BOT), false);
  assert.equal(isAppAuthor(undefined, BOT), false);
  const issues = [{ number: 16, author: { login: "pflanzendex-agent" }, body: PAIR("e2e", 77) }];
  assert.deepEqual(planFixes({ failed: ["e2e"], issues, author: BOT }), {
    fix: ["e2e"],
    skipped: [],
  });
});

test("US-QG-02: the marker must be a whole line, a mention inside prose does not block a fix", () => {
  const issues = [{ number: 12, author: BOT, body: "See Nightly-fixer-job: e2e in the text" }];
  assert.deepEqual(planFixes({ failed: ["e2e"], issues, author: BOT }), {
    fix: ["e2e"],
    skipped: [],
  });
});

test("US-QG-02: only the last two non-empty lines of an issue carry its marker", () => {
  assert.deepEqual(markerOf(`text\n${PAIR("e2e", 77)}\n\n`), { job: "e2e", run: "77" });
  assert.equal(markerOf(`${PAIR("e2e", 77)}\nmore text`), null, "a line after the marker");
  assert.equal(
    markerOf("Nightly-fixer-job: e2e\ntext\nNightly-fixer-run: 77"),
    null,
    "not adjacent",
  );
  assert.equal(
    markerOf("Nightly-fixer-job: e2e\nNightly-fixer-run: 77 and more"),
    null,
    "run line",
  );
  const issues = [{ number: 15, author: BOT, body: `${PAIR("e2e", 77)}\nmore text` }];
  assert.deepEqual(planFixes({ failed: ["e2e"], issues, author: BOT }), {
    fix: ["e2e"],
    skipped: [],
  });
});

test("US-QG-02: the bot login matches with the app prefix or the bot suffix, in either form", () => {
  assert.equal(normaliseLogin("app/pflanzendex-agent"), "pflanzendex-agent");
  assert.equal(normaliseLogin("pflanzendex-agent[bot]"), "pflanzendex-agent");
  assert.equal(normaliseLogin("pflanzendex-agent"), "pflanzendex-agent");
});

test("US-QG-02: an issue author given as gh's object matches the bot like a plain login does", () => {
  const issues = [{ number: 13, author: { login: BOT }, state: "OPEN", body: PAIR("perf", 70) }];
  assert.deepEqual(planFixes({ failed: ["perf"], issues, author: BOT }), {
    fix: [],
    skipped: [{ job: "perf", issue: 13 }],
  });
});

test("US-QG-02: a closed issue of the fixer does not block the next fix", () => {
  const issues = [{ number: 14, author: BOT, state: "CLOSED", body: PAIR("perf", 70) }];
  assert.deepEqual(planFixes({ failed: ["perf"], issues, author: BOT }), {
    fix: ["perf"],
    skipped: [],
  });
});

const NIGHTLY = {
  id: 77,
  path: ".github/workflows/nightly.yml",
  head_branch: "dev",
  head_sha: "a".repeat(40),
  conclusion: "failure",
  repository: { full_name: "PflanzenDex/PflanzenDex" },
  head_repository: { full_name: "PflanzenDex/PflanzenDex" },
};

test("US-QG-02: a run of another workflow, branch, repository or a green run is refused", () => {
  const repo = "PflanzenDex/PflanzenDex";
  assert.deepEqual(checkRun(NIGHTLY, { repo }), []);
  assert.equal(checkRun({ ...NIGHTLY, path: ".github/workflows/ci.yml" }, { repo }).length, 1);
  assert.equal(checkRun({ ...NIGHTLY, head_branch: "feature" }, { repo }).length, 1);
  assert.equal(
    checkRun({ ...NIGHTLY, head_repository: { full_name: "someone/fork" } }, { repo }).length,
    1,
  );
  assert.equal(checkRun({ ...NIGHTLY, conclusion: "success" }, { repo }).length, 1);
});

test("US-QG-02: the plan lists the failed fixable jobs and skips the ones with an open issue", () => {
  const jobs = [
    { id: 1, name: "suite (base)", conclusion: "failure" },
    { id: 2, name: "e2e shard 1", conclusion: "success" },
    { id: 3, name: "perf", conclusion: "cancelled" },
  ];
  const issues = [{ number: 20, author: BOT, state: "OPEN", body: PAIR("suite", 60) }];
  const plan = buildPlan({
    run: NIGHTLY,
    jobs,
    openIssues: issues,
    repo: "PflanzenDex/PflanzenDex",
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.runId, "77");
  assert.equal(plan.headSha, "a".repeat(40));
  assert.deepEqual(plan.fix, ["perf"]);
  assert.deepEqual(plan.skipped, [{ job: "suite", issue: 20 }]);
});

test("US-QG-02: a plan with an unknown failing job or a refused run is not ok", () => {
  const repo = "PflanzenDex/PflanzenDex";
  const unknown = buildPlan({
    run: NIGHTLY,
    jobs: [{ id: 5, name: "new job", conclusion: "failure" }],
    openIssues: [],
    repo,
  });
  assert.equal(unknown.ok, false);
  assert.ok(unknown.problems[0].includes("new job"));
  const refused = buildPlan({
    run: { ...NIGHTLY, conclusion: "success" },
    jobs: [],
    openIssues: [],
    repo,
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.problems.length, 1);
});
