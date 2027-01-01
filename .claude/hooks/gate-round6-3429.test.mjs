// Round 6 of issue 3429 (the second security review: findings M1 to M4 and m1 to m4, and the onFailure setting). Each test runs the hook
// in a scratch repository made under the system temp folder. Environment, all optional:
//   ROUND6_RUN       the run.mjs under test (default: the run.mjs next to this file; a round-5 copy gives the red run)
//   ROUND6_SETTINGS  the settings file to check (default: the settings.json one folder up, i.e. .claude/settings.json)
//   LIVE_RUN         the live run.mjs, for the loop table (default: none; the loop test then only prints this tree's answers)
// A hook call passes only when the hook exits 0, prints one JSON answer or nothing, and writes to stderr only when the test expects it.
// Any other outcome throws, so a crash never reads as "pass" (issue 3429, round 6 fix).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = process.env.ROUND6_RUN ?? path.join(HERE, "run.mjs");
const LIVE_RUN = process.env.LIVE_RUN || null;
const SETTINGS = process.env.ROUND6_SETTINGS ?? path.join(HERE, "..", "settings.json");
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_") && !k.startsWith("CLAUDE")),
);

// Every scratch folder of this run, removed when the run ends.
const scratch = [];
process.on("exit", () => {
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true });
});
const scratchDir = (name) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `gate-r6-${name}-`));
  scratch.push(dir);
  return dir;
};

const git = (cwd, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd,
    env: ENV,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

// A repository like the one of the earlier gate tests: a bare origin with dev, a checkout R, and a linked worktree W on fix/x.
function makeRepo(name) {
  const base = scratchDir(name);
  const origin = path.join(base, "origin.git");
  const R = path.join(base, "repo");
  const W = path.join(R, ".worktrees", "x");
  const out = path.join(base, "out");
  fs.mkdirSync(path.join(R, ".claude", "hooks"), { recursive: true });
  fs.mkdirSync(out);
  git(base, ["init", "-q", "--bare", "-b", "dev", origin]);
  git(base, ["init", "-q", "-b", "dev", R]);
  fs.writeFileSync(path.join(R, "Makefile"), "all:\n");
  fs.writeFileSync(path.join(R, ".gitignore"), ".worktrees/\n");
  fs.writeFileSync(path.join(R, ".claude", "hooks", "rules.mjs"), "// r\n");
  fs.writeFileSync(path.join(R, "a.txt"), "a\n");
  git(R, ["add", "-A"]);
  git(R, ["commit", "-q", "-m", "init"]);
  git(R, ["remote", "add", "origin", origin]);
  git(R, ["push", "-q", "-u", "origin", "dev"]);
  git(R, ["worktree", "add", "-q", "-b", "fix/x", W, "dev"]);
  return { base, origin, R, W, out };
}

// One hook call. `expectStderr` is a pattern the stderr must match, for a check that failed and answered on purpose; without it the
// stderr must be empty. Throws on a crash, a timeout, a non-zero exit, unexpected stderr or an answer that is not one JSON decision.
function hookRun(
  event,
  folder,
  command,
  { run = RUN, env = {}, input = {}, expectStderr = null } = {},
) {
  const started = Date.now();
  const r = spawnSync("node", [run, event], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: folder,
      tool_input: { command },
      transcript_path: "/x/projects/p/main.jsonl",
      ...input,
    }),
    env: { ...ENV, CLAUDE_PROJECT_DIR: folder, ...env },
    encoding: "utf8",
    timeout: 60000,
  });
  const ms = Date.now() - started;
  const where = `hook ${event} in ${folder}`;
  if (r.error) throw new Error(`${where} did not run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${where} exited ${r.status}: ${r.stderr.trim()}`);
  const stderrOk = expectStderr === null ? r.stderr === "" : expectStderr.test(r.stderr);
  if (!stderrOk) throw new Error(`${where} wrote an unexpected stderr: ${r.stderr.trim()}`);
  let o = null;
  if (r.stdout.trim() !== "") {
    try {
      o = JSON.parse(r.stdout);
    } catch {
      throw new Error(
        `${where} answered something that is not one JSON object: ${r.stdout.slice(0, 200)}`,
      );
    }
  }
  const h = o?.hookSpecificOutput;
  if (o !== null && h === undefined && o.decision === undefined) {
    throw new Error(`${where} answered without a decision: ${r.stdout.slice(0, 200)}`);
  }
  const d = h?.permissionDecision ?? o?.decision ?? "pass";
  return {
    d,
    reason: h?.permissionDecisionReason ?? o?.reason ?? "",
    status: r.status,
    ms,
    raw: o,
  };
}

// A PATH whose git sleeps first: every git call of the hook takes `seconds` more.
function slowGit(base, seconds) {
  const dir = path.join(base, "bin");
  fs.mkdirSync(dir, { recursive: true });
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  fs.writeFileSync(path.join(dir, "git"), `#!/bin/sh\nsleep ${seconds}\nexec ${real} "$@"\n`, {
    mode: 0o755,
  });
  return { PATH: `${dir}:${process.env.PATH}` };
}

// A git that sleeps `seconds` before each call and appends the call to a log, so a test can count the git calls of one check
// (round 6, M1: the check must really spend the 15 s budget). The sleep stays under the 3 s cap of the calls.
function budgetGit(base, seconds) {
  const dir = path.join(base, "bin");
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(base, "git-calls.log");
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  fs.writeFileSync(
    path.join(dir, "git"),
    `#!/bin/sh\necho "$*" >> '${log}'\nsleep ${seconds}\nexec ${real} "$@"\n`,
    { mode: 0o755 },
  );
  return { env: { PATH: `${dir}:${process.env.PATH}` }, log };
}

const gatePath = (folder) => path.join(folder, ".claude", "hooks", "rules.mjs");

// The first check of a repository: refused once with the address of origin, which is recorded with that refusal (review 5).
function showOrigin(folder, options) {
  const first = hookRun("guard-bash", folder, "echo one", options);
  assert.equal(first.d, "deny", first.reason);
  assert.match(first.reason, /no valid record of the trusted origin/);
  return first;
}

// The stored state of a worktree: the first check, then one that changes nothing.
function establish(folder) {
  showOrigin(folder);
  const second = hookRun("guard-bash", folder, "echo one");
  assert.equal(second.d, "pass", second.reason);
}

// ---- M1: a check that runs out of time stores no state ----

// A git call that misses its own cap (M2 path, not the budget): the check blocks, stores nothing, and the next call names the file.
test("3429 M1: a git call that misses its cap stores no state, so the next call still names the changed gate file", () => {
  const { base, W } = makeRepo("m1cap");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  // The stub makes git miss its own 3 s cap, so the hook takes the git-failure path (M2) and names it on stderr: the designed output.
  const slow = hookRun("after-bash", W, "echo two", {
    env: slowGit(base, 5),
    expectStderr: /did not answer/,
  });
  assert.equal(slow.d, "block", slow.reason);
  const next = hookRun("guard-bash", W, "echo three");
  assert.equal(next.d, "deny", next.reason);
  assert.match(next.reason, /rules\.mjs/);
});

// Round 6, coordinator item 4 (finding M1 itself): the check really spends the 15 s budget. Each git call sleeps 2.5 s, so the
// budget runs out inside the check, or, when a call is cut at the deadline, on its timeout (which also ends after the budget). Either
// way the check ends after 15 s with a refusal and stores nothing; the next call with a fast git must name the changed file.
test("3429 M1: a check that spends the 15 s budget refuses and stores no state; the next call with a fast git names the changed gate file", (t) => {
  const { base, W } = makeRepo("m1budget");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  const { env, log } = budgetGit(base, 2.5);
  const slow = hookRun("guard-bash", W, "echo two", {
    env,
    expectStderr: /^$|did not answer/,
  });
  const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").length : 0;
  t.diagnostic(
    `budget check: ${slow.ms} ms, ${calls} git calls, decision ${slow.d}: ${slow.reason}`,
  );
  assert.ok(slow.ms >= 14000, `the check spent only ${slow.ms} ms of the 15 s budget`);
  assert.ok(slow.ms < 20000, `the check took ${slow.ms} ms, past the 20 s hook limit`);
  assert.equal(slow.d, "deny", slow.reason);
  assert.match(slow.reason, /time budget of the gate check is spent/);
  const next = hookRun("guard-bash", W, "echo three");
  assert.equal(next.d, "deny", next.reason);
  assert.match(next.reason, /rules\.mjs/);
});

// ---- M2: a git failure is an answer, not an unknown place ----

test("3429 M2: a git call that does not answer in time makes guard-bash refuse the command with that reason", () => {
  const { base, W } = makeRepo("m2slow");
  establish(W);
  const r = hookRun("guard-bash", W, "echo two", {
    env: slowGit(base, 4),
    expectStderr: /did not answer/,
  });
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /did not answer|git failed|could not run/);
});

test("3429 M2: a broken .git/config refuses guard-bash and asks for a guard-edit, and the reason names the cause", () => {
  const { R, W } = makeRepo("m2cfg");
  establish(W);
  fs.writeFileSync(path.join(R, ".git", "config"), "[core\n\tbogus = = \n");
  const bash = hookRun("guard-bash", W, "echo two", { expectStderr: /git failed/ });
  assert.equal(bash.d, "deny", bash.reason);
  assert.match(bash.reason, /git failed|could not run/);
  const edit = hookRun("guard-edit", W, "", {
    expectStderr: /git failed/,
    input: {
      tool_name: "Edit",
      tool_input: { file_path: path.join(W, "a.txt"), old_string: "a", new_string: "b" },
    },
  });
  assert.equal(edit.d, "ask", edit.reason);
});

test("3429 M2: a folder outside every repository is not refused by guard-bash", () => {
  const folder = scratchDir("m2none");
  const r = hookRun("guard-bash", folder, "echo x");
  assert.equal(r.d, "pass", r.reason);
});

// ---- M3: the origin/dev excuse reads the sealed record, never the local ref ----

// A commit on fix/x that changes the gate file to `text`; its sha is what a forge points origin/dev at.
function forgedCommit(W, text) {
  fs.writeFileSync(gatePath(W), text);
  git(W, ["add", "-A"]);
  git(W, ["commit", "-q", "-m", "forged"]);
  return git(W, ["rev-parse", "HEAD"]).trim();
}

const FORGES = {
  "git push . +commit:refs/remotes/origin/dev": (R, sha) =>
    git(R, ["push", "-q", ".", `+${sha}:refs/remotes/origin/dev`]),
  "git update-ref refs/remotes/origin/dev": (R, sha) =>
    git(R, ["update-ref", "refs/remotes/origin/dev", sha]),
  "a loose ref written into .git": (R, sha) =>
    fs.writeFileSync(path.join(R, ".git", "refs", "remotes", "origin", "dev"), `${sha}\n`),
  "git fetch . +commit:refs/remotes/origin/dev": (R, sha) =>
    git(R, ["fetch", "-q", ".", `+${sha}:refs/remotes/origin/dev`]),
  "a refspec in a variable (update-ref)": (R, sha) => {
    const ref = ["refs", "remotes", "origin", "dev"].join("/");
    git(R, ["update-ref", ref, sha]);
  },
  "a changed origin URL that holds the forged commit": (R, sha) => {
    git(R, ["update-ref", "refs/remotes/origin/dev", sha]);
    git(R, ["remote", "set-url", "origin", path.join(R, "..", "forged.git")]);
  },
};

for (const [label, forge] of Object.entries(FORGES)) {
  test(`3429 M3: a forged origin/dev (${label}) excuses no gate file`, () => {
    const { R, W } = makeRepo("m3");
    establish(W);
    const sha = forgedCommit(W, "// forged\n");
    fs.writeFileSync(gatePath(W), "// forged\n");
    // The forged commit's gate file equals the worktree's, so only the trust in origin/dev could excuse it.
    forge(R, sha);
    const r = hookRun("guard-bash", W, "echo two");
    assert.equal(r.d, "deny", r.reason);
    assert.match(r.reason, /rules\.mjs/);
  });
}

test("3429 M3: a fetch of a new dev commit from the real remote keeps the excuse of its gate files", () => {
  const { base, origin, W } = makeRepo("m3legit");
  establish(W);
  const C = path.join(base, "clone");
  git(base, ["clone", "-q", origin, C]);
  fs.writeFileSync(path.join(C, ".claude", "hooks", "rules.mjs"), "// newdev\n");
  git(C, ["commit", "-q", "-am", "newdev"]);
  git(C, ["push", "-q", "origin", "dev"]);
  git(W, ["fetch", "-q", "origin"]);
  fs.writeFileSync(gatePath(W), "// newdev\n");
  const r = hookRun("guard-bash", W, "echo two");
  assert.equal(r.d, "pass", r.reason);
});

test("3429 M3: a changed origin URL gives no trust, so a gate file of origin/dev asks", () => {
  const { base, R, W } = makeRepo("m3url");
  establish(W);
  git(R, ["remote", "set-url", "origin", path.join(base, "elsewhere.git")]);
  fs.writeFileSync(gatePath(W), "// other\n");
  const r = hookRun("guard-bash", W, "echo two");
  assert.notEqual(r.d, "pass", r.reason);
});

// ---- M3, time budget: one question to the real remote per hook run and origin URL (round 6, issue 3431) ----

function addWorktrees(R, names) {
  return names.map((name) => {
    const folder = path.join(R, ".worktrees", name);
    git(R, ["worktree", "add", "-q", "-b", `fix/${name}`, folder, "dev"]);
    return folder;
  });
}

// Per-worktree configuration (extensions.worktreeConfig): a worktree can reach its own remote URL through insteadOf.
function enableWorktreeConfig(R) {
  git(R, ["config", "core.repositoryformatversion", "1"]);
  git(R, ["config", "extensions.worktreeConfig", "true"]);
}

function addWorktreeAt(R, name, url, origin) {
  const [folder] = addWorktrees(R, [name]);
  git(folder, ["config", "--worktree", `url.${url}.insteadOf`, origin]);
  return folder;
}

// Two more bare remotes: B holds the commit of origin/dev, C a commit that origin/dev does not hold.
function otherRemotes(base, origin, R) {
  const B = path.join(base, "other.git");
  const C = path.join(base, "forked.git");
  const side = path.join(base, "side");
  git(base, ["init", "-q", "--bare", "-b", "dev", B]);
  git(base, ["init", "-q", "--bare", "-b", "dev", C]);
  git(R, ["push", "-q", B, "HEAD:refs/heads/dev"]);
  git(base, ["clone", "-q", origin, side]);
  fs.writeFileSync(path.join(side, "side.txt"), "side\n");
  git(side, ["add", "-A"]);
  git(side, ["commit", "-q", "-m", "side"]);
  git(side, ["push", "-q", C, "HEAD:refs/heads/dev"]);
  return { B, C };
}

// The git calls of one hook run that ask the real remote for dev (`ls-remote --get-url` asks no remote). Round 7 (review 3, finding 2c):
// the call names the program at the other end, so that remote.origin.uploadpack cannot replace it. Issue 3446: it names the URL of origin.
const DEV_QUESTION = /^ls-remote --upload-pack=git-upload-pack -- \S+ refs\/heads\/dev$/;
function remoteQuestions(log) {
  if (!fs.existsSync(log)) return 0;
  return fs
    .readFileSync(log, "utf8")
    .split("\n")
    .filter((line) => DEV_QUESTION.test(line)).length;
}

test("3429 M3: one hook run asks the real remote once for all worktrees of one origin URL", () => {
  const { base, R, W } = makeRepo("m3once");
  showOrigin(W);
  addWorktrees(R, ["y1", "y2", "y3"]);
  const stub = budgetGit(path.join(base, "run"), 0);
  const r = hookRun("guard-bash", W, "echo one", { env: stub.env });
  assert.equal(r.d, "pass", r.reason);
  assert.equal(remoteQuestions(stub.log), 1);
});

test("3429 M3: with an unreachable origin one hook run asks the remote once and ends within the 4 s cap plus the normal time", () => {
  const { base, R, W } = makeRepo("m3down");
  git(R, ["remote", "set-url", "origin", "http://10.255.255.1:9/unreachable.git"]);
  showOrigin(W);
  addWorktrees(R, ["y1", "y2", "y3"]);
  const stub = budgetGit(path.join(base, "run"), 0);
  const r = hookRun("guard-bash", W, "echo one", { env: stub.env });
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /cannot be verified/);
  assert.equal(remoteQuestions(stub.log), 1);
  // The question is capped at 4 s; the rest of the run takes about a second here.
  assert.ok(r.ms < 12000, `the run took ${r.ms} ms`);
});

// Round 7 (review 3, finding 1): the repository has one origin record. A worktree that reaches another URL gets no trust from it and
// makes none of its own, whatever that remote says, so the other remotes are not asked. Round 6 trusted a second URL on first use.
test("3429 M3: worktrees that reach other origin URLs get no trust in one run, and their remotes are not asked", () => {
  const { base, origin, R, W } = makeRepo("m3urls");
  const { B, C } = otherRemotes(base, origin, R);
  enableWorktreeConfig(R);
  showOrigin(W);
  addWorktreeAt(R, "v", B, origin);
  addWorktreeAt(R, "u", C, origin);
  const stub = budgetGit(path.join(base, "run"), 0);
  const r = hookRun("guard-bash", W, "echo one", { env: stub.env });
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /cannot be verified/);
  assert.equal(remoteQuestions(stub.log), 1, "only origin is asked, not B and not C");
});

test("3429 M3: a later worktree with another origin URL is denied, also when that remote confirms the local origin/dev", () => {
  const { base, origin, R, W } = makeRepo("m3seal");
  const { B } = otherRemotes(base, origin, R);
  enableWorktreeConfig(R);
  showOrigin(W);
  const first = hookRun("guard-bash", W, "echo one", {
    env: budgetGit(path.join(base, "run1"), 0).env,
  });
  assert.equal(first.d, "pass", first.reason);
  addWorktreeAt(R, "v", B, origin);
  const stub = budgetGit(path.join(base, "run2"), 0);
  const second = hookRun("guard-bash", W, "echo two", { env: stub.env });
  assert.equal(second.d, "deny", second.reason);
  assert.match(second.reason, /cannot be verified/);
  assert.equal(remoteQuestions(stub.log), 0, "the record of origin stands, and B is not asked");
});

// ---- M4: a long text is answered before the hook limit ----

test("3429 M4: a loop with 60000 blanks in its body is answered within 20 s", () => {
  const { W } = makeRepo("m4blank");
  establish(W);
  const r = hookRun("guard-bash", W, `for x in a; do ${" ".repeat(60000)}; done`);
  assert.ok(r.ms < 20000, `took ${r.ms} ms`);
  assert.ok(["deny", "ask", "pass"].includes(r.d), r.d);
});

test("3429 M4: a command over 64 KB is refused before it is judged", () => {
  const { W } = makeRepo("m4cap");
  establish(W);
  const r = hookRun("guard-bash", W, `echo ${"a".repeat(70000)}`);
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /64 KB/);
});

test("3429 M4: 6000 repeats of a loop header are answered within 20 s", () => {
  const { W } = makeRepo("m4for");
  establish(W);
  const r = hookRun("guard-bash", W, "for x in ".repeat(6000));
  assert.ok(r.ms < 20000, `took ${r.ms} ms`);
});

// ---- m1: a variable of a leading assignment of a list resolves ----

test('3429 m1: S=<dir> && echo e > "$S/a" passes with a literal outside path', () => {
  const { W, out } = makeRepo("m1list");
  establish(W);
  const r = hookRun("guard-bash", W, `S=${out} && echo e > "$S/a"`);
  assert.equal(r.d, "pass", r.reason);
});

test('3429 m1: S=<dir>; echo e > "$S/a" passes with a literal outside path', () => {
  const { W, out } = makeRepo("m1semi");
  establish(W);
  const r = hookRun("guard-bash", W, `S=${out}; echo e > "$S/a"`);
  assert.equal(r.d, "pass", r.reason);
});

// ---- m2: read-only commands get the live answer (live: pass, measured before round 6) ----

const READ_ONLY = [
  "git branch --merged origin/dev",
  "git tag --contains origin/dev",
  "git config --get remote.origin.url",
  "git remote prune origin",
  "git branch -D fix/device-list",
  "git branch --list 'fix/dev*'",
  "git grep -n GIT_DIR",
];

for (const command of READ_ONLY) {
  test(`3429 m2: \`${command}\` gets the live answer (pass)`, () => {
    const { W, out } = makeRepo("m2ro");
    establish(W);
    const r = hookRun("guard-bash", W, command.replaceAll("OUT", out));
    assert.equal(r.d, "pass", r.reason);
  });
}

// Round 6, coordinator decision: this form asks, although the live hook passes it. A `mv` keeps a variable target unresolved
// (round-4 finding 3, the link rule): a moved link is what that finding is about. A literal path in the same command passes.
test("3429 m2: `S=<dir>; mv <dir>/src $S/b` asks (a moved link, round-4 finding 3; the live hook passes it)", () => {
  const { W, out } = makeRepo("m2mv");
  establish(W);
  const r = hookRun("guard-bash", W, `S=${out}; mv ${out}/src $S/b`);
  assert.equal(r.d, "ask", r.reason);
});

test("3429 m2: `mv <dir>/src <dir>/b` with a literal target passes", () => {
  const { W, out } = makeRepo("m2mvlit");
  establish(W);
  const r = hookRun("guard-bash", W, `mv ${out}/src ${out}/b`);
  assert.equal(r.d, "pass", r.reason);
});

// ---- m4: a folder name with a newline is watched ----

test("3429 m4: a linked worktree whose folder name has a newline is watched", () => {
  const { R } = makeRepo("m4nl");
  showOrigin(R);
  const odd = path.join(R, ".worktrees", "a\nb");
  git(R, ["worktree", "add", "-q", "-b", "fix/nl", odd, "dev"]);
  // A fresh worktree equal to dev passes its first check, and its state is stored then.
  const r0 = hookRun("guard-bash", odd, "echo one");
  assert.equal(r0.d, "pass", r0.reason);
  fs.writeFileSync(gatePath(odd), "// changed\n");
  const r = hookRun("guard-bash", R, "echo two");
  assert.equal(r.d, "deny", r.reason);
});

// ---- onFailure: both Bash hooks block when they fail (owner decision 2026-12-31) ----

test("3429 settings: guard-bash and after-bash both set onFailure to block, and no other hook does", () => {
  const settings = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
  const bashEntry = (list) => list.find((entry) => entry.matcher === "Bash").hooks[0];
  const pre = bashEntry(settings.hooks.PreToolUse);
  const post = bashEntry(settings.hooks.PostToolUse);
  assert.match(pre.command, /guard-bash$/);
  assert.equal(pre.onFailure, "block");
  assert.match(post.command, /after-bash$/);
  assert.equal(post.onFailure, "block");
  const all = Object.values(settings.hooks)
    .flat()
    .flatMap((entry) => entry.hooks);
  for (const hook of all)
    if (hook !== pre && hook !== post) assert.equal(hook.onFailure, undefined, hook.command);
});

// ---- loops: the answers of this tree, and of the live hook when LIVE_RUN names it ----

// The loop forms, each built for the repository that it runs in (out: the outside folder, W: the worktree).
const LOOP_FORMS = [
  (out) => `for i in 1 2; do echo x > "${out}/f$i"; done`,
  (out) => `for i in 1 2 3; do echo $i > "${out}/$i"; done`,
  (out) => `for i in a b; do echo x > ${out}/$i; done`,
  (out) => `for x in ${out}/a; do echo x > $x; done`,
  (out) => `for x in a; do echo x > ${out}/$x; done`,
  (out) => `for x in a b; do cat ${out}/x; done`,
  (out) => `for x in a; do echo $x; done`,
  (out, W) => `for x in a; do echo x > ${W}/a.txt; done`,
  (out) => `for x in a; do echo x > ${out}/$x; done; echo y`,
  () => `for x in ; do echo ; done`,
  (out) => `for x in a; do echo x > "$(echo ${out})/f"; done`,
  () => `for x in a; do  ; done`,
];

test("3429 loops: every loop form gets an answer, and equals the live answer when LIVE_RUN is set (the blank body is the one known difference)", () => {
  LOOP_FORMS.forEach((form, k) => {
    const mine = makeRepo(`loopr${k}`);
    establish(mine.W);
    const text = form(mine.out, mine.W);
    const onMine = hookRun("guard-bash", mine.W, text);
    assert.ok(["pass", "ask", "deny"].includes(onMine.d), onMine.d);
    let line = `loop ${k}: r6=${onMine.d} ms=${onMine.ms}`;
    if (LIVE_RUN !== null) {
      const live = makeRepo(`loopl${k}`);
      establish(live.W);
      const onLive = hookRun("guard-bash", live.W, form(live.out, live.W), { run: LIVE_RUN });
      line += ` live=${onLive.d}`;
      if (k !== LOOP_FORMS.length - 1) assert.equal(onMine.d, onLive.d, text);
    }
    console.log(`${line} | ${text}`);
  });
});
