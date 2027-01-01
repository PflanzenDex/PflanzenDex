// US-QG-02 (issue 2670): the publish job turns a checked report into issues, comments and one pull request per fix.
// Every test uses a fake runner: no gh, git or node command runs for real, and no issue or pull request is made.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishRun, PublishError } from "./publish.mjs";
import { ReportError } from "./report.mjs";

const RUN = "77";
const SHA = "a".repeat(40);
const REPO = "PflanzenDex/PflanzenDex";
const TOKEN = "ghs_testonlytoken0000000000";
const BOT = "pflanzendex-agent[bot]";

const MODIFY = `diff --git a/app/x.ts b/app/x.ts
index 1111111..2222222 100644
--- a/app/x.ts
+++ b/app/x.ts
@@ -1 +1 @@
-a
+b
`;

const MAKEFILE = `diff --git a/Makefile b/Makefile
index 1111111..2222222 100644
--- a/Makefile
+++ b/Makefile
@@ -1 +1 @@
-a
+b
`;

function ok(stdout = "") {
  return { code: 0, stdout, stderr: "" };
}

/** A fake runner: answers the commands the publish job uses and records every call. */
function makeRunner(state = {}) {
  const calls = [];
  const run = async (file, args, options = {}) => {
    calls.push({ file, args, options });
    return answer(state, file, args);
  };
  return { run, calls };
}

/** The canned stdout of the gh commands the publish job reads; a gh command not listed here prints nothing. */
const GH_ANSWERS = {
  "issue list": (state, args) =>
    JSON.stringify(
      args.includes("nightly") ? (state.rolling ? [state.rolling] : []) : (state.issues ?? []),
    ),
  "issue view": (state) => JSON.stringify({ comments: state.comments ?? [] }),
  "pr list": (state) => JSON.stringify(state.prs ?? []),
  "pr create": () => `https://github.com/${REPO}/pull/42\n`,
};

function answer(state, file, args) {
  if (file === "node")
    return ok(`WARNING: board not set\nCreated #41: https://github.com/${REPO}/issues/41\n`);
  if (file === "git") return gitAnswer(state, args);
  const reply = file === "gh" ? GH_ANSWERS[`${args[0]} ${args[1]}`] : undefined;
  return ok(reply ? reply(state, args) : "");
}

function gitAnswer(state, args) {
  if (args.includes("diff")) return ok(`${(state.staged ?? ["app/x.ts"]).join("\n")}\n`);
  if (args[0] === "apply" && args[1] === "--check" && state.applyFails)
    return { code: 1, stdout: "", stderr: "patch does not apply" };
  return ok();
}

function entry(job, outcome, extra = {}) {
  return {
    job,
    outcome,
    cause: "the lint rule fired on a generated file",
    log_excerpt: "Error: lint failed",
    patch: outcome === "fix" || outcome === "gate" ? `patches/${job}.diff` : null,
    ...extra,
  };
}

function reportText(entries, runId = RUN) {
  return JSON.stringify({ schema: 1, run_id: runId, entries });
}

function setup(t, { jobs = ["perf"], entries = [entry("perf", "fix")], state = {}, text } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), "nightly-publish-"));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const fake = makeRunner(state);
  const ctx = {
    runId: RUN,
    headSha: SHA,
    repo: REPO,
    jobs,
    reportText: text ?? reportText(entries),
    readPatch: async () => state.patch ?? MODIFY,
    run: fake.run,
    scratch,
    workdir: scratch,
    token: TOKEN,
    log: () => {},
  };
  return { ctx, calls: fake.calls };
}

const argOf = (args, flag) => args[args.indexOf(flag) + 1];
const callsOf = (calls, file, word) =>
  calls.filter((call) => call.file === file && call.args.includes(word));
const writes = (calls) =>
  calls.filter(
    (call) =>
      call.file === "node" ||
      (call.file === "gh" && ["create", "comment"].includes(call.args[1])) ||
      (call.file === "git" && ["push", "commit"].some((w) => call.args.includes(w))),
  );

test("US-QG-02: a fix opens a bug issue first, then a ready pull request against dev, and never merges", async (t) => {
  const { ctx, calls } = setup(t);
  const result = await publishRun(ctx);
  const issue = callsOf(calls, "node", "create")[0];
  assert.equal(argOf(issue.args, "--type"), "bug");
  assert.equal(argOf(issue.args, "--epic"), "QG");
  assert.equal(argOf(issue.args, "--priority"), "P1");
  const push = callsOf(calls, "git", "push")[0];
  assert.deepEqual(push.args.slice(1), ["origin", "HEAD:refs/heads/fix/nightly-77-perf"]);
  const pr = callsOf(calls, "gh", "create")[0];
  assert.equal(argOf(pr.args, "--base"), "dev");
  assert.equal(argOf(pr.args, "--head"), "fix/nightly-77-perf");
  assert.equal(pr.args.includes("--draft"), false);
  assert.ok(argOf(pr.args, "--title").includes("(US-QG-02)"));
  const body = readFileSync(argOf(pr.args, "--body-file"), "utf8");
  assert.ok(body.includes("Closes #41"));
  assert.ok(body.includes("[skip-changelog]"));
  assert.ok(body.includes("## Lessons"));
  assert.equal(
    calls.some((call) => call.file === "gh" && call.args[0] === "pr" && call.args[1] === "merge"),
    false,
  );
  assert.equal(
    calls.some((call) => call.args.includes("ready")),
    false,
  );
  assert.deepEqual(result.results, [
    { job: "perf", outcome: "fix", action: "pr", issue: 41, pr: 42 },
  ]);
});

test("US-QG-02: the token reaches git and gh only through the environment, never through argv", async (t) => {
  const { ctx, calls } = setup(t);
  await publishRun(ctx);
  for (const call of calls) {
    assert.equal(call.args.join(" ").includes(TOKEN), false, `${call.file} ${call.args[0]}`);
  }
  const push = callsOf(calls, "git", "push")[0];
  assert.equal(push.options.env.GIT_CONFIG_KEY_0, "http.https://github.com/.extraheader");
  const header = push.options.env.GIT_CONFIG_VALUE_0;
  assert.ok(header.startsWith("AUTHORIZATION: basic "));
  const decoded = Buffer.from(header.slice("AUTHORIZATION: basic ".length), "base64").toString(
    "utf8",
  );
  assert.equal(decoded, `x-access-token:${TOKEN}`);
  assert.equal(callsOf(calls, "gh", "create")[0].options.env.GH_TOKEN, TOKEN);
});

test("US-QG-02: a patch that the agent marks as gate becomes an issue with the diff, and no branch is made", async (t) => {
  const { ctx, calls } = setup(t, { entries: [entry("perf", "gate")], state: { patch: MAKEFILE } });
  const result = await publishRun(ctx);
  assert.equal(
    calls.some((call) => call.file === "git" && call.args.includes("worktree")),
    false,
  );
  assert.equal(callsOf(calls, "git", "push").length, 0);
  assert.equal(callsOf(calls, "gh", "create").length, 0);
  const body = readFileSync(argOf(callsOf(calls, "node", "create")[0].args, "--body-file"), "utf8");
  assert.ok(body.includes("Makefile"));
  assert.ok(body.includes("```"));
  assert.ok(body.includes("Nightly-fixer-job: perf"));
  assert.ok(
    body.endsWith("Nightly-fixer-run: 77\n") || body.trimEnd().endsWith("Nightly-fixer-run: 77"),
  );
  assert.equal(result.results[0].outcome, "gate");
});

test("US-QG-02: a staged change that differs from the patch's files stops the publish, and no pull request is made", async (t) => {
  const { ctx, calls } = setup(t, { state: { staged: ["app/x.ts", "Makefile"] } });
  await assert.rejects(
    publishRun(ctx),
    (error) => error instanceof PublishError && /differ from the patch/.test(error.message),
  );
  assert.equal(callsOf(calls, "gh", "create").length, 0);
  assert.equal(callsOf(calls, "git", "push").length, 0);
});

test("US-QG-02: a patch that does not apply becomes an issue, and nothing is pushed", async (t) => {
  const { ctx, calls } = setup(t, { state: { applyFails: true } });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 0);
  const body = readFileSync(argOf(callsOf(calls, "node", "create")[0].args, "--body-file"), "utf8");
  assert.ok(body.includes("does not apply"));
  assert.equal(result.results[0].action, "issue");
});

test("US-QG-02: an unfixed job becomes a bug issue with its cause and no branch", async (t) => {
  const { ctx, calls } = setup(t, { entries: [entry("perf", "unfixed", { patch: null })] });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "node", "create").length, 1);
  assert.equal(
    calls.some((call) => call.file === "git"),
    false,
  );
  assert.equal(result.results[0].outcome, "unfixed");
});

test("US-QG-02: a flake is one comment on the open nightly issue, with no pull request and no new issue", async (t) => {
  const rolling = {
    number: 7,
    title: "Nightly suite on dev is failing",
    body: "",
    author: { login: "github-actions" },
    state: "OPEN",
  };
  const { ctx, calls } = setup(t, {
    jobs: ["e2e", "perf"],
    entries: [entry("e2e", "flake", { patch: null }), entry("perf", "flake", { patch: null })],
    state: { rolling },
  });
  await publishRun(ctx);
  const comments = callsOf(calls, "gh", "comment");
  assert.equal(comments.length, 1);
  assert.equal(argOf(comments[0].args, "comment"), "7");
  const body = readFileSync(argOf(comments[0].args, "--body-file"), "utf8");
  assert.ok(body.includes("Nightly-fixer-run: 77"));
  assert.ok(body.includes("e2e") && body.includes("perf"));
  assert.equal(callsOf(calls, "gh", "create").length, 0);
  assert.equal(callsOf(calls, "node", "create").length, 0);
});

test("US-QG-02: a flake with no open nightly issue opens one flake issue that carries the run marker", async (t) => {
  const { ctx, calls } = setup(t, { entries: [entry("perf", "flake", { patch: null })] });
  await publishRun(ctx);
  const created = callsOf(calls, "node", "create");
  assert.equal(created.length, 1);
  const body = readFileSync(argOf(created[0].args, "--body-file"), "utf8");
  assert.ok(body.includes("Nightly-fixer-run: 77"));
  assert.ok(body.includes("Nightly-fixer-kind: flake"));
});

test("US-QG-02: a second publish for the same run creates nothing twice", async (t) => {
  const issues = [
    {
      number: 41,
      author: { login: BOT },
      state: "OPEN",
      title: "t",
      body: "x\nNightly-fixer-job: perf\nNightly-fixer-run: 77\n",
    },
  ];
  const comments = [{ body: "earlier\nNightly-fixer-run: 77" }];
  const rolling = {
    number: 7,
    title: "Nightly suite on dev is failing",
    body: "",
    author: { login: "github-actions" },
    state: "OPEN",
  };
  const { ctx, calls } = setup(t, {
    jobs: ["e2e", "perf"],
    entries: [entry("e2e", "flake", { patch: null }), entry("perf", "fix")],
    state: { issues, comments, rolling },
  });
  const result = await publishRun(ctx);
  assert.deepEqual(writes(calls), []);
  assert.equal(result.results.find((row) => row.job === "perf").action, "skipped");
});

test("US-QG-02: an open pull request for the branch stops a second fix for the same job", async (t) => {
  const { ctx, calls } = setup(t, { state: { prs: [{ number: 42 }] } });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 0);
  assert.equal(callsOf(calls, "node", "create").length, 0);
  assert.equal(result.results[0].action, "skipped");
});

test("US-QG-02: a report that does not match the plan stops the publish before any write", async (t) => {
  const { ctx, calls } = setup(t, { entries: [entry("lighthouse", "fix")] });
  await assert.rejects(
    publishRun(ctx),
    (error) => error instanceof ReportError && error.code === "unknown-job",
  );
  assert.deepEqual(writes(calls), []);
});

test("US-QG-02: agent text in an issue body cannot mention anyone or close an issue", async (t) => {
  const { ctx, calls } = setup(t, {
    entries: [
      entry("perf", "unfixed", { patch: null, cause: "ping @maintainer, this closes #2670" }),
    ],
  });
  await publishRun(ctx);
  const body = readFileSync(argOf(callsOf(calls, "node", "create")[0].args, "--body-file"), "utf8");
  assert.equal(body.includes("@maintainer"), false);
  assert.equal(/closes #\d/i.test(body), false);
  assert.ok(body.includes("Nightly-fixer-job: perf"));
});
