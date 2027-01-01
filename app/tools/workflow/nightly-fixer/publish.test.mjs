// US-QG-02 (issue 2670): the publish job turns a checked report into issues, comments and one pull request per fix.
// Every test uses a fake runner: no gh, git or node command runs for real, and no issue or pull request is made.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishRun, PublishError } from "./publish.mjs";
import { ReportError } from "./report.mjs";
import { stagedProblems, statusProblems } from "./publish/verify.mjs";

const RUN = "77";
const SHA = "a".repeat(40);
const REPO = "PflanzenDex/PflanzenDex";
const TOKEN = "ghs_testonlytoken0000000000";
const BOT = "pflanzendex-agent[bot]";
const BLOB = "b".repeat(40);
const ZERO = "0".repeat(40);

const MODIFY = `diff --git a/app/x.ts b/app/x.ts
index 1111111..2222222 100644
--- a/app/x.ts
+++ b/app/x.ts
@@ -1 +1 @@
-a
+b
`;

const FIXER_TOOL = `diff --git a/app/tools/workflow/nightly-fixer/jobs.mjs b/app/tools/workflow/nightly-fixer/jobs.mjs
index 1111111..2222222 100644
--- a/app/tools/workflow/nightly-fixer/jobs.mjs
+++ b/app/tools/workflow/nightly-fixer/jobs.mjs
@@ -1 +1 @@
-a
+b
`;

const FIXER_PROMPT = `diff --git a/.github/nightly-fixer/prompt.md b/.github/nightly-fixer/prompt.md
index 1111111..2222222 100644
--- a/.github/nightly-fixer/prompt.md
+++ b/.github/nightly-fixer/prompt.md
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

function fail(stderr) {
  return { code: 1, stdout: "", stderr };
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
  if (file === "gh" && args[0] === "api")
    return state.remoteBranch ? ok("{}") : fail("gh: Not Found (HTTP 404)");
  if (file === "gh" && args[0] === "pr" && args[1] === "create" && state.prFails) {
    state.prFails = false;
    return fail("pr create rejected");
  }
  const reply = file === "gh" ? GH_ANSWERS[`${args[0]} ${args[1]}`] : undefined;
  return ok(reply ? reply(state, args) : "");
}

function gitAnswer(state, args) {
  if (args[0] === "push" && state.pushFailsOnce) {
    state.pushFailsOnce = false;
    return fail("push rejected");
  }
  if (args[0] === "status")
    return ok((state.status ?? [" M app/x.ts"]).map((entry) => `${entry}\0`).join(""));
  if (args[0] === "diff" && args.includes("--raw"))
    return ok(
      (state.staged ?? ["app/x.ts"])
        .map((path) => `:100644 100644 ${BLOB} ${SHA} M\0${path}\0`)
        .join(""),
    );
  if (args[0] === "apply" && args[1] === "--check" && state.applyFails)
    return fail("patch does not apply");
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
    readPatch: async (relative) => state.patches?.[relative] ?? state.patch ?? MODIFY,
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
const bodyOf = (call) => readFileSync(argOf(call.args, "--body-file"), "utf8");

test("US-QG-02: a fix pushes the branch, then opens a bug issue, then a ready pull request against dev, and never merges", async (t) => {
  const { ctx, calls } = setup(t);
  const result = await publishRun(ctx);
  const push = calls.findIndex((call) => call.file === "git" && call.args.includes("push"));
  const issue = calls.findIndex((call) => call.file === "node" && call.args.includes("create"));
  const pr = calls.findIndex((call) => call.file === "gh" && call.args[1] === "create");
  assert.ok(push >= 0 && push < issue && issue < pr, "the order is push, issue, pull request");
  assert.deepEqual(calls[push].args.slice(1), ["origin", "HEAD:refs/heads/fix/nightly-77-perf"]);
  assert.equal(argOf(calls[issue].args, "--type"), "bug");
  assert.equal(argOf(calls[issue].args, "--epic"), "QG");
  assert.equal(argOf(calls[issue].args, "--priority"), "P1");
  assert.equal(argOf(calls[pr].args, "--base"), "dev");
  assert.equal(argOf(calls[pr].args, "--head"), "fix/nightly-77-perf");
  assert.equal(calls[pr].args.includes("--draft"), false);
  assert.ok(argOf(calls[pr].args, "--title").includes("(US-QG-02)"));
  const body = bodyOf(calls[pr]);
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

test("US-QG-02: local git commands get an empty GH_TOKEN; only the push and gh get the token", async (t) => {
  const { ctx, calls } = setup(t);
  await publishRun(ctx);
  const local = calls.filter((call) => call.file === "git" && !call.args.includes("push"));
  assert.ok(local.length >= 4, "worktree, apply, add and commit run locally");
  for (const call of local) {
    assert.equal(call.options.env?.GH_TOKEN, "", call.args[0]);
  }
  assert.equal(callsOf(calls, "git", "push")[0].options.env.GH_TOKEN, TOKEN);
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
  const body = bodyOf(callsOf(calls, "node", "create")[0]);
  assert.ok(body.includes("Makefile"));
  assert.ok(body.includes("```"));
  assert.ok(body.includes("Nightly-fixer-job: perf"));
  assert.ok(body.trimEnd().endsWith("Nightly-fixer-run: 77"));
  assert.equal(result.results[0].outcome, "gate");
});

test("US-QG-02: a fix that touches the fixer's own tools or its prompt is held as an issue, and no branch is made", async (t) => {
  for (const [patch, path] of [
    [FIXER_TOOL, "app/tools/workflow/nightly-fixer/jobs.mjs"],
    [FIXER_PROMPT, ".github/nightly-fixer/prompt.md"],
  ]) {
    const { ctx, calls } = setup(t, { entries: [entry("perf", "fix")], state: { patch } });
    await publishRun(ctx);
    assert.equal(
      calls.some((call) => call.file === "git" && call.args.includes("worktree")),
      false,
    );
    assert.equal(callsOf(calls, "git", "push").length, 0);
    assert.equal(callsOf(calls, "gh", "create").length, 0);
    const created = callsOf(calls, "node", "create");
    assert.equal(created.length, 1);
    assert.ok(bodyOf(created[0]).includes(path));
  }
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

test("US-QG-02: a worktree that holds a file the patch does not name stops the publish before the commit", async (t) => {
  const { ctx, calls } = setup(t, { state: { status: [" M app/x.ts", "?? build/out.js"] } });
  await assert.rejects(
    publishRun(ctx),
    (error) => error instanceof PublishError && /differ from the patch/.test(error.message),
  );
  assert.equal(callsOf(calls, "git", "commit").length, 0);
  assert.equal(callsOf(calls, "git", "push").length, 0);
});

test("US-QG-02: the status and the index check refuse an ignored file, a rename, a symlink and a type change", () => {
  assert.deepEqual(statusProblems(" M app/x.ts\0", ["app/x.ts"]), []);
  assert.ok(statusProblems("!! build/out.js\0", ["app/x.ts"]).length > 0, "ignored file");
  assert.ok(statusProblems("?? Makefile\0", ["app/x.ts"]).length > 0, "unnamed file");
  assert.ok(statusProblems("R  new.ts\0old.ts\0", ["new.ts"]).length > 0, "rename");
  assert.deepEqual(
    stagedProblems(`:000000 100644 ${ZERO} ${BLOB} A\0app/new.ts\0`, ["app/new.ts"]),
    [],
  );
  assert.deepEqual(
    stagedProblems(`:100644 000000 ${BLOB} ${ZERO} D\0app/old.ts\0`, ["app/old.ts"]),
    [],
  );
  assert.deepEqual(
    stagedProblems(`:100644 100755 ${BLOB} ${BLOB} M\0app/x.ts\0`, ["app/x.ts"]),
    [],
  );
  assert.ok(
    stagedProblems(`:100644 120000 ${BLOB} ${BLOB} M\0app/x.ts\0`, ["app/x.ts"]).length > 0,
    "symlink mode",
  );
  assert.ok(
    stagedProblems(`:120000 120000 ${BLOB} ${BLOB} M\0app/x.ts\0`, ["app/x.ts"]).length > 0,
    "symlink source",
  );
  assert.ok(
    stagedProblems(`:100644 100644 ${BLOB} ${BLOB} T\0app/x.ts\0`, ["app/x.ts"]).length > 0,
    "type change",
  );
  assert.ok(
    stagedProblems(`:100644 100644 ${BLOB} ${BLOB} M\0app/x.ts\0`, ["app/x.ts", "Makefile"])
      .length > 0,
    "unnamed path",
  );
});

test("US-QG-02: a patch that does not apply becomes an issue, and nothing is pushed", async (t) => {
  const { ctx, calls } = setup(t, { state: { applyFails: true } });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 0);
  const body = bodyOf(callsOf(calls, "node", "create")[0]);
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
  const body = bodyOf(comments[0]);
  assert.ok(body.endsWith("Nightly-fixer-run: 77\n"));
  assert.ok(body.includes("e2e") && body.includes("perf"));
  assert.equal(callsOf(calls, "gh", "create").length, 0);
  assert.equal(callsOf(calls, "node", "create").length, 0);
});

test("US-QG-02: a flake text says what the agent reports and keeps its cause inside a fence", async (t) => {
  const rolling = {
    number: 7,
    title: "t",
    body: "",
    author: { login: "github-actions" },
    state: "OPEN",
  };
  const cause = "the rerun passed ```js\nx``` and pinged @dev for #12";
  const { ctx, calls } = setup(t, {
    jobs: ["perf"],
    entries: [entry("perf", "flake", { patch: null, cause })],
    state: { rolling },
  });
  await publishRun(ctx);
  const body = bodyOf(callsOf(calls, "gh", "comment")[0]);
  assert.ok(body.includes("the agent reports"));
  assert.equal(body.includes("passed again"), false);
  assert.equal(body.includes("@dev"), false);
  assert.ok(body.includes("````"), "the fence is longer than the backticks of the cause");
});

test("US-QG-02: a flake with no open nightly issue opens one flake issue that carries the run marker", async (t) => {
  const { ctx, calls } = setup(t, { entries: [entry("perf", "flake", { patch: null })] });
  await publishRun(ctx);
  const created = callsOf(calls, "node", "create");
  assert.equal(created.length, 1);
  const body = bodyOf(created[0]);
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
  const prs = [{ number: 42, isCrossRepository: false, author: { login: BOT } }];
  const comments = [{ author: { login: BOT }, body: "earlier\nNightly-fixer-run: 77" }];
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
    state: { issues, comments, rolling, prs },
  });
  const result = await publishRun(ctx);
  assert.deepEqual(writes(calls), []);
  assert.equal(result.results.find((row) => row.job === "perf").action, "skipped");
});

test("US-QG-02: an issue of the run without its pull request opens the pull request and no second issue", async (t) => {
  const issues = [
    {
      number: 41,
      author: { login: BOT },
      state: "OPEN",
      title: "t",
      body: "x\nNightly-fixer-job: perf\nNightly-fixer-run: 77\n",
    },
  ];
  const { ctx, calls } = setup(t, { state: { issues } });
  await publishRun(ctx);
  assert.equal(callsOf(calls, "node", "create").length, 0);
  assert.equal(callsOf(calls, "gh", "create").length, 1);
  assert.ok(bodyOf(callsOf(calls, "gh", "create")[0]).includes("Closes #41"));
});

test("US-QG-02: an open pull request of this repository by the bot stops a second fix for the same job", async (t) => {
  const prs = [{ number: 42, isCrossRepository: false, author: { login: BOT } }];
  const { ctx, calls } = setup(t, { state: { prs } });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 0);
  assert.equal(callsOf(calls, "node", "create").length, 0);
  assert.equal(result.results[0].action, "skipped");
});

test("US-QG-02: a pull request from a fork or by another author does not stop the fix", async (t) => {
  const prs = [
    { number: 42, isCrossRepository: true, author: { login: BOT } },
    { number: 43, isCrossRepository: false, author: { login: "someone" } },
  ];
  const { ctx, calls } = setup(t, { state: { prs } });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 1);
  assert.equal(result.results[0].action, "pr");
});

test("US-QG-02: an issue whose marker is not its last lines does not count as the run's issue", async (t) => {
  const issues = [
    {
      number: 41,
      author: { login: BOT },
      state: "OPEN",
      title: "t",
      body: "Nightly-fixer-job: perf\nNightly-fixer-run: 77\nmore text after the markers",
    },
  ];
  const { ctx, calls } = setup(t, {
    entries: [entry("perf", "unfixed", { patch: null })],
    state: { issues },
  });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "node", "create").length, 1);
  assert.equal(result.results[0].action, "issue");
});

test("US-QG-02: a flake comment counts as this run's only when the bot wrote it and it ends with the run line", async (t) => {
  const rolling = {
    number: 7,
    title: "t",
    body: "",
    author: { login: "github-actions" },
    state: "OPEN",
  };
  const foreign = [{ author: { login: "someone" }, body: "Nightly-fixer-run: 77" }];
  const moved = [{ author: { login: BOT }, body: "Nightly-fixer-run: 77\nlater text" }];
  for (const comments of [foreign, moved]) {
    const { ctx, calls } = setup(t, {
      jobs: ["perf"],
      entries: [entry("perf", "flake", { patch: null })],
      state: { rolling, comments },
    });
    await publishRun(ctx);
    assert.equal(callsOf(calls, "gh", "comment").length, 1);
  }
});

test("US-QG-02: a report that does not match the plan stops the publish before any write", async (t) => {
  const { ctx, calls } = setup(t, { entries: [entry("lighthouse", "fix")] });
  await assert.rejects(
    publishRun(ctx),
    (error) => error instanceof ReportError && error.code === "unknown-job",
  );
  assert.deepEqual(writes(calls), []);
});

test("US-QG-02: a credential shape in any patch refuses the whole run before any write", async (t) => {
  const leaked = "+const token = 'ghs_abcdefghijklmnop'\n";
  const { ctx, calls } = setup(t, {
    jobs: ["perf", "e2e"],
    entries: [entry("perf", "fix"), entry("e2e", "gate")],
    state: { patches: { "patches/e2e.diff": MAKEFILE.replace("+b\n", leaked) } },
  });
  await assert.rejects(
    publishRun(ctx),
    (error) => error instanceof ReportError && error.code === "token-found",
  );
  assert.equal(calls.filter((call) => call.file === "git").length, 0);
  assert.deepEqual(writes(calls), []);
});

test("US-QG-02: a failed push leaves nothing half done, and the next publish of the run pushes, opens the issue and the pull request", async (t) => {
  const state = { pushFailsOnce: true };
  const first = setup(t, { state });
  await assert.rejects(
    publishRun(first.ctx),
    (error) => error instanceof PublishError && /push failed/.test(error.message),
  );
  assert.equal(callsOf(first.calls, "node", "create").length, 0);
  assert.equal(callsOf(first.calls, "gh", "create").length, 0);
  const second = setup(t, { state });
  const result = await publishRun(second.ctx);
  assert.equal(callsOf(second.calls, "git", "push").length, 1);
  assert.equal(callsOf(second.calls, "node", "create").length, 1);
  assert.equal(callsOf(second.calls, "gh", "create").length, 1);
  assert.equal(result.results[0].action, "pr");
});

test("US-QG-02: a failed pull request reuses the issue of the first attempt and creates no second one", async (t) => {
  const first = setup(t, { state: { prFails: true } });
  await assert.rejects(
    publishRun(first.ctx),
    (error) => error instanceof PublishError && /pr create failed/.test(error.message),
  );
  assert.equal(callsOf(first.calls, "node", "create").length, 1);
  const issues = [
    {
      number: 41,
      author: { login: BOT },
      state: "OPEN",
      title: "t",
      body: "x\nNightly-fixer-job: perf\nNightly-fixer-run: 77\n",
    },
  ];
  const second = setup(t, { state: { issues } });
  await publishRun(second.ctx);
  assert.equal(callsOf(second.calls, "node", "create").length, 0);
  assert.ok(bodyOf(callsOf(second.calls, "gh", "create")[0]).includes("Closes #41"));
});

test("US-QG-02: an existing remote branch of the run is reused: no second push, and the pull request opens on it", async (t) => {
  const { ctx, calls } = setup(t, { state: { remoteBranch: true } });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 0);
  assert.equal(
    calls.some((call) => call.file === "git" && call.args.includes("worktree")),
    false,
  );
  assert.equal(callsOf(calls, "gh", "create").length, 1);
  assert.equal(result.results[0].action, "pr");
});

test("US-QG-02: a held diff is cut to keep the issue under GitHub's size limit, and the other entries still publish", async (t) => {
  const huge = MAKEFILE + `+${"y".repeat(99)}\n`.repeat(1000);
  const { ctx, calls } = setup(t, {
    jobs: ["perf", "e2e"],
    entries: [entry("perf", "gate"), entry("e2e", "unfixed", { patch: null })],
    state: { patch: huge },
  });
  const result = await publishRun(ctx);
  const creates = callsOf(calls, "node", "create");
  assert.equal(creates.length, 2);
  const body = bodyOf(creates[0]);
  assert.ok(Buffer.byteLength(body) < 65536);
  assert.ok(body.includes("run artifact"));
  assert.ok(body.trimEnd().endsWith("Nightly-fixer-run: 77"));
  assert.deepEqual(
    result.results.map((row) => row.outcome),
    ["gate", "unfixed"],
  );
});

test("US-QG-02: a patch over 200 KB is held as too large, and the other entries still publish", async (t) => {
  const { ctx, calls } = setup(t, {
    jobs: ["perf", "e2e"],
    entries: [entry("perf", "fix"), entry("e2e", "unfixed", { patch: null })],
    state: { patch: MAKEFILE + "+".repeat(200_001) },
  });
  const result = await publishRun(ctx);
  assert.equal(callsOf(calls, "git", "push").length, 0);
  const creates = callsOf(calls, "node", "create");
  assert.equal(creates.length, 2);
  const body = bodyOf(creates[0]);
  assert.ok(body.includes("too large"));
  assert.ok(Buffer.byteLength(body) < 65536);
  assert.deepEqual(
    result.results.map((row) => row.outcome),
    ["fix", "unfixed"],
  );
});

test("US-QG-02: agent text in an issue body cannot mention anyone or close an issue", async (t) => {
  const { ctx, calls } = setup(t, {
    entries: [
      entry("perf", "unfixed", { patch: null, cause: "ping @maintainer, this closes #2670" }),
    ],
  });
  await publishRun(ctx);
  const body = bodyOf(callsOf(calls, "node", "create")[0]);
  assert.equal(body.includes("@maintainer"), false);
  assert.equal(/closes #\d/i.test(body), false);
  assert.ok(body.includes("Nightly-fixer-job: perf"));
});
