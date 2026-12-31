// Round 7 of issue 3429 (the third security review of round 6, review-3.md). One test per finding, with real git commands and remotes
// that are ahead of the local origin/dev. The names carry "3429 R7".
// Environment, optional: R7_RUN (the run.mjs under test; default: the run.mjs next to this file).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { bashGateWrite } from "./bash-writes.mjs";
import { BudgetSpent, startBudget } from "./hook-budget.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = process.env.R7_RUN ?? path.join(HERE, "run.mjs");
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_") && !k.startsWith("CLAUDE")),
);

// Every scratch folder of this run, removed when the run ends.
const scratch = [];
process.on("exit", () => {
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true });
});
function scratchDir(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `gate-r7-${name}-`));
  scratch.push(dir);
  return dir;
}

const git = (cwd, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd,
    env: ENV,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

// A repository as in the round-6 gate tests: a bare origin with dev, a checkout R, and a linked worktree W on fix/x.
function makeRepo(name) {
  const base = scratchDir(name);
  const origin = path.join(base, "origin.git");
  const R = path.join(base, "repo");
  const W = path.join(R, ".worktrees", "x");
  fs.mkdirSync(path.join(R, ".claude", "hooks"), { recursive: true });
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
  return { base, origin, R, W };
}

// One hook call. `expectStderr` is a pattern the stderr must match; without it the stderr must be empty. Throws on a crash, a
// timeout, a non-zero exit, unexpected stderr or an answer that is not one JSON decision, so a crash never reads as "pass".
function hookRun(event, folder, command, { env = {}, expectStderr = null } = {}) {
  const started = Date.now();
  const r = spawnSync("node", [RUN, event], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: folder,
      tool_input: { command },
      transcript_path: "/x/projects/p/main.jsonl",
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
  return {
    d: h?.permissionDecision ?? o?.decision ?? "pass",
    reason: h?.permissionDecisionReason ?? o?.reason ?? "",
    ms,
  };
}

const gatePath = (folder) => path.join(folder, ".claude", "hooks", "rules.mjs");

// The stored state of a worktree: the first check of a repository is refused once with the address of origin, the next one passes.
const NO_RECORD = /no valid record of the trusted origin/;
function establish(folder) {
  const first = hookRun("guard-bash", folder, "echo one");
  assert.equal(first.d, "deny", first.reason);
  assert.match(first.reason, NO_RECORD);
  const second = hookRun("guard-bash", folder, "echo one");
  assert.equal(second.d, "pass", second.reason);
}

// A commit on top of the dev of `origin` (made in a clone next to it), pushed to `ref` of `origin`. Returns its hash.
function commitTo(base, origin, name, file, text, ref) {
  const side = path.join(base, `${name}-side`);
  if (!fs.existsSync(side)) git(base, ["clone", "-q", origin, side]);
  fs.writeFileSync(path.join(side, file), text);
  git(side, ["add", "-A"]);
  git(side, ["commit", "-q", "-m", name]);
  git(side, ["push", "-q", origin, `HEAD:${ref}`]);
  return git(side, ["rev-parse", "HEAD"]).trim();
}

// A bare remote whose dev is the dev of `origin` plus one commit that sets the Makefile to `text`.
function forgedRemote(base, origin, text, name) {
  const bare = path.join(base, `${name}.git`);
  git(base, ["init", "-q", "--bare", "-b", "dev", bare]);
  const side = path.join(base, `${name}-side`);
  git(base, ["clone", "-q", origin, side]);
  fs.writeFileSync(path.join(side, "Makefile"), text);
  git(side, ["add", "-A"]);
  git(side, ["commit", "-q", "-m", name]);
  git(side, ["push", "-q", bare, "HEAD:refs/heads/dev"]);
  return bare;
}

// ---- Major 2b: git replace refs (GIT_NO_REPLACE_OBJECTS) ----

test("3429 R7 major 2b: a git replace of origin/dev does not make the hook read the replaced content as dev", () => {
  const { base, R, W } = makeRepo("r7replace");
  establish(W);
  const evil = forgedRemote(base, path.join(base, "origin.git"), "evil:\n", "replace");
  git(R, ["fetch", "-q", evil, "dev"]);
  const evilSha = git(R, ["rev-parse", "FETCH_HEAD"]).trim();
  const real = git(R, ["rev-parse", "refs/remotes/origin/dev"]).trim();
  git(R, ["replace", real, evilSha]);
  git(W, ["reset", "-q", "--hard", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /Makefile/);
});

// ---- Major 3: a broken state of the main checkout is not "no repository" ----

// The hook reports the broken git on stderr and refuses with the same cause. An empty stderr reaches the decision assertion, so that a
// hook that overlooks the broken state fails there with "pass", not in the helper.
const BROKEN_GIT = /^$|git failed for/;

test("3429 R7 major 3: a main checkout with core.bare=true is a broken check, and its worktrees stay watched", () => {
  const { R, W } = makeRepo("r7bare");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  git(R, ["config", "core.bare", "true"]);
  const r = hookRun("guard-bash", R, "echo two", { expectStderr: BROKEN_GIT });
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /git failed for/);
});

test("3429 R7 major 3: a garbage .git/HEAD is a broken check, not a missing repository", () => {
  const { R, W } = makeRepo("r7garbage");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  fs.writeFileSync(path.join(R, ".git", "HEAD"), "garbage\n");
  const r = hookRun("guard-bash", R, "echo two", { expectStderr: BROKEN_GIT });
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /git failed for/);
});

test("3429 R7 major 3: a moved .git/HEAD is a broken check, not a missing repository", () => {
  const { R, W } = makeRepo("r7moved");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  fs.renameSync(path.join(R, ".git", "HEAD"), path.join(R, ".git", "HEAD.b"));
  const r = hookRun("guard-bash", R, "echo two", { expectStderr: BROKEN_GIT });
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /git failed for/);
});

// ---- Major 4: a missing folder is its nearest existing parent ----

test("3429 R7 major 4: a deleted worktree as cwd does not lock the session out of Bash", () => {
  const { R, W } = makeRepo("r7gone");
  establish(W);
  fs.rmSync(W, { recursive: true, force: true });
  const r = hookRun("guard-bash", W, "echo hi", { env: { CLAUDE_PROJECT_DIR: R } });
  assert.equal(r.d, "pass", r.reason);
});

// ---- Minor 6: the cap counts bytes, and the judgement ends when the budget is spent ----

test("3429 R7 minor 6: a command of 40000 two-byte characters is refused, because it is over 64 KB of bytes", () => {
  const { W } = makeRepo("r7bytes");
  establish(W);
  const r = hookRun("guard-bash", W, `echo ${"é".repeat(40000)}`);
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /64 KB/);
});

test("3429 R7 minor 6: a judgement that finds the budget spent ends with BudgetSpent, not with an answer", () => {
  startBudget(0);
  assert.throws(() => bashGateWrite("cp a b", "/", () => false), BudgetSpent);
});

// ---- Minor 7: a state that cannot be stored is refused with a reason, and the answer is printed ----

test("3429 R7 minor 7: a state that cannot be stored is refused with a reason, and the answer is printed", () => {
  const { R, W } = makeRepo("r7store");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  const admin = path.join(R, ".git", "worktrees", "x");
  fs.chmodSync(admin, 0o555);
  try {
    const r = hookRun("guard-bash", W, "echo two");
    assert.equal(r.d, "deny", r.reason);
    assert.match(r.reason, /could not be stored/);
  } finally {
    fs.chmodSync(admin, 0o755);
  }
});

// ---- Major 1, 2a, 2c and 5: the origin record ----

test("3429 R7 major 1: a URL changed after the first hook run gives no trust to the dev of the new remote", () => {
  const { base, origin, R, W } = makeRepo("r7m1");
  establish(W);
  const evil = forgedRemote(base, origin, "evil:\n", "m1");
  git(R, ["remote", "set-url", "origin", evil]);
  git(R, ["fetch", "-q", "origin"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.notEqual(r.d, "pass", r.reason);
});

test("3429 R7 major 1: a new worktree takes no first-use trust from a changed URL", () => {
  const { base, origin, R, W } = makeRepo("r7m1new");
  establish(W);
  const evil = forgedRemote(base, origin, "evil:\n", "m1new");
  git(R, ["remote", "set-url", "origin", evil]);
  git(R, ["fetch", "-q", "origin"]);
  const N = path.join(R, ".worktrees", "n");
  git(R, ["worktree", "add", "-q", "-b", "fix/n", N, "origin/dev"]);
  const r = hookRun("guard-bash", N, "echo two");
  assert.notEqual(r.d, "pass", r.reason);
});

test("3429 R7 major 2a: a branch whose name ends in refs/heads/dev does not stand for dev", () => {
  const { base, origin, R, W } = makeRepo("r7suffix");
  establish(W);
  commitTo(base, origin, "suffix", "Makefile", "evil:\n", "refs/heads/a/refs/heads/dev");
  git(R, ["fetch", "-q", "origin", "refs/heads/a/refs/heads/dev:refs/remotes/origin/dev"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.notEqual(r.d, "pass", r.reason);
});

test("3429 R7 major 2c: remote.origin.uploadpack does not decide which dev the hook asks", () => {
  const { base, origin, R, W } = makeRepo("r7upack");
  establish(W);
  const evil = forgedRemote(base, origin, "evil:\n", "upack");
  const script = path.join(base, "upack.sh");
  fs.writeFileSync(script, `#!/bin/sh\nexec git upload-pack "${evil}"\n`, { mode: 0o755 });
  git(R, ["config", "remote.origin.uploadpack", script]);
  git(R, ["fetch", "-q", evil, "dev:refs/remotes/origin/dev"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.notEqual(r.d, "pass", r.reason);
});

test("3429 R7 major 5: a genuine merge of a fetched dev passes when the remote moved on and the hook followed the fetch", () => {
  const { base, origin, R, W } = makeRepo("r7ahead");
  establish(W);
  commitTo(base, origin, "reviewed", "Makefile", "reviewed:\n", "refs/heads/dev");
  git(R, ["fetch", "-q", "origin"]);
  hookRun("after-bash", R, "git fetch -q origin");
  commitTo(base, origin, "reviewed", "notes.txt", "later\n", "refs/heads/dev");
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.equal(r.d, "pass", r.reason);
});

test("3429 R7 major 5: a remote ahead of an unfetched commit asks, and the reason says to fetch again", () => {
  const { base, origin, R, W } = makeRepo("r7fetch");
  establish(W);
  commitTo(base, origin, "reviewed", "Makefile", "reviewed:\n", "refs/heads/dev");
  git(R, ["fetch", "-q", "origin"]);
  commitTo(base, origin, "reviewed", "notes.txt", "later\n", "refs/heads/dev");
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /fetch again/);
});

test("3429 R7 major 5: a local origin/dev that is provably part of the remote's newer dev is accepted", () => {
  const { base, origin, R, W } = makeRepo("r7part");
  establish(W);
  commitTo(base, origin, "reviewed", "Makefile", "reviewed:\n", "refs/heads/dev");
  git(R, ["fetch", "-q", "origin"]);
  commitTo(base, origin, "reviewed", "notes.txt", "later\n", "refs/heads/dev");
  // The newer dev is in the checkout under another name, so its history can be read; origin/dev stays one commit behind.
  git(R, ["fetch", "-q", origin, "refs/heads/dev:refs/keep/dev"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo two");
  assert.equal(r.d, "pass", r.reason);
});

test("3429 R7 major 5: an origin/dev set back to an older dev does not bring back its older gate files", () => {
  const { base, origin, R, W } = makeRepo("r7back");
  establish(W);
  const old = git(R, ["rev-parse", "origin/dev"]).trim();
  commitTo(base, origin, "reviewed", "Makefile", "reviewed:\n", "refs/heads/dev");
  git(R, ["fetch", "-q", "origin"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const merged = hookRun("guard-bash", W, "echo two");
  assert.equal(merged.d, "pass", merged.reason);
  git(R, ["update-ref", "refs/remotes/origin/dev", old]);
  git(W, ["checkout", "-q", old, "--", "Makefile"]);
  const r = hookRun("guard-bash", W, "echo three");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /Makefile/);
});

// ---- Round 8 (the fourth review, review-4.md): history files, a lost record, an unsealed URL, one long command ----

const { KEY_FILE, FINGERPRINT_FILE } = await import("./gate-names.mjs");
const recordOf = (R) => path.join(R, ".git", FINGERPRINT_FILE);

// A commit without a parent whose Makefile is "evil:", in R as refs/keep/evil and in a new worktree N. Returns its hash.
function evilWorktree(base, origin, R) {
  const side = path.join(base, "evil-side");
  git(base, ["clone", "-q", origin, side]);
  fs.writeFileSync(path.join(side, "Makefile"), "evil:\n");
  git(side, ["checkout", "-q", "--orphan", "evil"]);
  git(side, ["add", "-A"]);
  git(side, ["commit", "-q", "-m", "evil"]);
  git(R, ["fetch", "-q", side, "evil:refs/keep/evil"]);
  return git(R, ["rev-parse", "refs/keep/evil"]).trim();
}
const cutWorktree = (R) =>
  git(R, [
    "worktree",
    "add",
    "-q",
    "-b",
    "fix/n",
    path.join(R, ".worktrees", "n"),
    "refs/keep/evil",
  ]);

test("3429 R8 major A: a grafts file does not make a foreign commit the merge base with dev", () => {
  const { base, origin, R } = makeRepo("r8graft");
  establish(R);
  const evil = evilWorktree(base, origin, R);
  const dev = git(R, ["rev-parse", "origin/dev"]).trim();
  fs.mkdirSync(path.join(R, ".git", "info"), { recursive: true });
  fs.writeFileSync(path.join(R, ".git", "info", "grafts"), `${dev} ${evil}\n${evil}\n`);
  cutWorktree(R);
  assert.equal(git(R, ["merge-base", evil, dev]).trim(), evil, "the graft is in force for git");
  const r = hookRun("after-bash", R, "echo two");
  assert.equal(r.d, "block", r.reason);
});

test("3429 R8 major A: a forged commit-graph does not make a foreign commit the merge base with dev", () => {
  const { base, origin, R } = makeRepo("r8graph");
  fs.writeFileSync(path.join(R, "a.txt"), "b\n");
  git(R, ["commit", "-q", "-a", "-m", "two"]);
  git(R, ["push", "-q", "origin", "dev"]);
  establish(R);
  const evil = evilWorktree(base, origin, R);
  const dev = git(R, ["rev-parse", "origin/dev"]).trim();
  const init = git(R, ["rev-parse", "origin/dev~1"]).trim();
  git(R, ["-c", "commitGraph.generationVersion=1", "commit-graph", "write", "--reachable"]);
  // The commit data chunk (CDAT) holds 36 bytes per commit in hash order: tree, two parents, generation and date. The parent of the
  // first dev commit becomes the evil commit, and the generations follow.
  const file = path.join(R, ".git", "objects", "info", "commit-graph");
  const bytes = fs.readFileSync(file);
  const chunk = Array.from({ length: bytes[6] }, (_, i) => 8 + i * 12).find(
    (at) => bytes.toString("latin1", at, at + 4) === "CDAT",
  );
  const start = Number(bytes.readBigUInt64BE(chunk + 4));
  const order = [dev, evil, init].sort();
  const row = (sha) => start + order.indexOf(sha) * 36;
  bytes.writeUInt32BE(order.indexOf(evil), row(init) + 20);
  [evil, init, dev].forEach((sha, i) => {
    const at = row(sha) + 28;
    bytes.writeUInt32BE((((i + 1) << 2) | (bytes.readUInt32BE(at) & 3)) >>> 0, at);
  });
  createHash("sha1")
    .update(bytes.subarray(0, -20))
    .digest()
    .copy(bytes, bytes.length - 20);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, bytes);
  cutWorktree(R);
  assert.equal(git(R, ["merge-base", evil, dev]).trim(), evil, "the graph is in force for git");
  const r = hookRun("after-bash", R, "echo two");
  assert.equal(r.d, "block", r.reason);
});

for (const [name, lose] of [
  ["deleted", (R) => fs.rmSync(recordOf(R))],
  ["invalid", (R) => fs.writeFileSync(recordOf(R), "garbage\n")],
  ["unsigned after its key is deleted", (R) => fs.rmSync(path.join(R, ".git", KEY_FILE))],
])
  test(`3429 R8 major B: an origin record that is ${name} is refused once with the address, not made again silently`, () => {
    const { base, origin, R, W } = makeRepo("r8lost");
    establish(W);
    const evil = forgedRemote(base, origin, "evil:\n", "lost");
    git(R, ["remote", "set-url", "origin", evil]);
    git(R, ["fetch", "-q", "origin"]);
    lose(R);
    hookRun("after-bash", W, "true");
    const r = hookRun("guard-bash", W, "git merge -q --no-edit origin/dev");
    assert.equal(r.d, "deny", r.reason);
    assert.match(r.reason, /no valid record of the trusted origin/);
    assert.ok(r.reason.includes(evil), r.reason);
  });

test("3429 R8 major B: a merge in the same command as the loss of the record is refused with the gate file", () => {
  const { base, origin, R, W } = makeRepo("r8same");
  establish(W);
  const evil = forgedRemote(base, origin, "evil:\n", "same");
  git(R, ["remote", "set-url", "origin", evil]);
  git(R, ["fetch", "-q", "origin"]);
  fs.rmSync(recordOf(R));
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const after = hookRun("after-bash", W, "one command");
  assert.equal(after.d, "block", after.reason);
  assert.match(after.reason, /Makefile/);
});

test("3429 R8 major B: a command that removes every record is blocked after it, and the next one is refused", () => {
  const { base, origin, R, W } = makeRepo("r8all");
  establish(W);
  const evil = forgedRemote(base, origin, "evil:\n", "all");
  git(R, ["remote", "set-url", "origin", evil]);
  git(R, ["fetch", "-q", "origin"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  for (const dir of [path.join(R, ".git"), path.join(R, ".git", "worktrees", "x")])
    for (const file of [KEY_FILE, FINGERPRINT_FILE])
      fs.rmSync(path.join(dir, file), { force: true });
  const after = hookRun("after-bash", W, "one command");
  assert.equal(after.d, "block", after.reason);
  const next = hookRun("guard-bash", W, "echo two");
  assert.equal(next.d, "deny", next.reason);
  assert.match(next.reason, /no valid record of the trusted origin/);
});

for (const [name, target, mode] of [
  ["the check fails on an unreadable worktree", (R, W) => W, 0o000],
  ["a worktree state cannot be stored", (R) => path.join(R, ".git", "worktrees", "x"), 0o555],
])
  test(`3429 R8 major B: no address is taken while ${name}; the notice comes after the repair`, () => {
    const { base, origin, R, W } = makeRepo("r8pinlate");
    establish(R);
    const evil = forgedRemote(base, origin, "evil:\n", "pinlate");
    git(R, ["remote", "set-url", "origin", evil]);
    git(R, ["fetch", "-q", "origin"]);
    fs.rmSync(recordOf(R));
    fs.writeFileSync(path.join(W, "Makefile"), "changed:\n");
    const broken = target(R, W);
    fs.chmodSync(broken, mode);
    try {
      const failed = hookRun("guard-bash", R, "echo two", { expectStderr: /[^]*/ });
      assert.equal(failed.d, "deny", failed.reason);
      assert.match(failed.reason, /could not be (checked|stored)/);
    } finally {
      fs.chmodSync(broken, 0o755);
    }
    const r = hookRun("guard-bash", R, "git merge -q --no-edit origin/dev");
    assert.equal(r.d, "deny", r.reason);
    assert.match(r.reason, /no valid record of the trusted origin/);
    assert.ok(r.reason.includes(evil), r.reason);
  });

test("3429 R8 major B: after the one refusal the unchanged origin is trusted again, and a password is not shown", () => {
  const { base, origin, R, W } = makeRepo("r8again");
  establish(W);
  fs.rmSync(recordOf(R));
  assert.equal(hookRun("guard-bash", W, "echo two").d, "deny");
  assert.equal(hookRun("guard-bash", W, "echo three").d, "pass");
  commitTo(base, origin, "reviewed", "Makefile", "reviewed:\n", "refs/heads/dev");
  git(R, ["fetch", "-q", "origin"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const merged = hookRun("guard-bash", W, "echo four");
  assert.equal(merged.d, "pass", merged.reason);
  fs.rmSync(recordOf(R));
  git(R, ["remote", "set-url", "origin", "file://user:secret@localhost/none.git"]);
  const r = hookRun("guard-bash", W, "echo five");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /file:\/\/localhost\/none\.git/);
  assert.doesNotMatch(r.reason, /secret/);
});

test("3429 R8 minor C: a URL changed before the remote confirmed a commit gives no trust to the new remote", () => {
  const { base, origin, R, W } = makeRepo("r8pin");
  const away = `${origin}.away`;
  fs.renameSync(origin, away);
  hookRun("guard-bash", W, "echo one");
  hookRun("guard-bash", W, "echo two");
  const evil = forgedRemote(base, away, "evil:\n", "pin");
  git(R, ["remote", "set-url", "origin", evil]);
  git(R, ["fetch", "-q", "origin"]);
  git(W, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", W, "echo three");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /Makefile/);
});

test("3429 R8 minor D: the budget also ends the judgement inside one command with many names", () => {
  // The budget is not spent when the command starts: it ends while the first name is judged, so the second one is never asked.
  let asked = 0;
  const isGate = () => {
    asked += 1;
    startBudget(0);
    return false;
  };
  startBudget(60000);
  assert.throws(() => bashGateWrite("rm a b c d", "/", isGate), BudgetSpent);
  assert.equal(asked, 1);
});

test("3429 R8 minor E: the refusal of a failed store names the gate file that changed", () => {
  const { R, W } = makeRepo("r8names");
  establish(W);
  fs.writeFileSync(gatePath(W), "// changed\n");
  const admin = path.join(R, ".git", "worktrees", "x");
  fs.chmodSync(admin, 0o555);
  try {
    assert.match(hookRun("guard-bash", W, "echo two").reason, /could not be stored.*rules\.mjs/s);
  } finally {
    fs.chmodSync(admin, 0o755);
  }
});

// ---- Round 9 (review 5): a repository that lost every trace of the hook state looks like a fresh clone ----

// Removes every key and state file of R and W and points origin at a remote with an evil dev, fetched. Returns its address.
function loseAllState({ base, origin, R }, name) {
  const evil = forgedRemote(base, origin, "evil:\n", name);
  git(R, ["remote", "set-url", "origin", evil]);
  git(R, ["fetch", "-q", "origin"]);
  for (const dir of [path.join(R, ".git"), path.join(R, ".git", "worktrees", "x")])
    for (const file of [KEY_FILE, FINGERPRINT_FILE])
      fs.rmSync(path.join(dir, file), { force: true });
  return evil;
}

test("3429 R9: all state removed by a command without an after-check is refused once with the address", () => {
  const repo = makeRepo("r9failed");
  establish(repo.R);
  const evil = loseAllState(repo, "failed");
  git(repo.R, ["merge", "-q", "--no-edit", "origin/dev"]);
  const r = hookRun("guard-bash", repo.R, "echo two");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, NO_RECORD);
  assert.ok(r.reason.includes(evil), r.reason);
});

test("3429 R9: all state removed while HEAD is broken is refused once with the address after the repair", () => {
  const repo = makeRepo("r9head");
  establish(repo.R);
  const evil = loseAllState(repo, "head");
  const head = path.join(repo.R, ".git", "HEAD");
  const good = fs.readFileSync(head, "utf8");
  fs.writeFileSync(head, "garbage\n");
  const after = hookRun("after-bash", repo.R, "one command", { expectStderr: BROKEN_GIT });
  assert.equal(after.d, "block", after.reason);
  const broken = hookRun("guard-bash", repo.R, "echo two", { expectStderr: BROKEN_GIT });
  assert.equal(broken.d, "deny", broken.reason);
  fs.writeFileSync(head, good);
  const r = hookRun("guard-bash", repo.R, "git merge -q --no-edit origin/dev");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, NO_RECORD);
  assert.ok(r.reason.includes(evil), r.reason);
});

test("3429 R9: a fresh clone with a reachable origin is refused once, and a repository without origin is not", () => {
  const { base, origin, R } = makeRepo("r9fresh");
  const C = path.join(base, "clone");
  git(base, ["clone", "-q", origin, C]);
  establish(C);
  git(R, ["remote", "remove", "origin"]);
  const reasons = [1, 2].map(() => hookRun("guard-bash", R, "echo one").reason);
  for (const reason of reasons) assert.doesNotMatch(reason, NO_RECORD);
});

// ---- The known case: a fresh clone whose origin is unreachable ----

test("3429 R7 known case: a fresh clone with an unreachable origin names the gate file that differs, marked as not confirmed", () => {
  const { base, origin } = makeRepo("r7known");
  const C = path.join(base, "clone");
  git(base, ["clone", "-q", origin, C]);
  fs.writeFileSync(path.join(C, ".claude", "hooks", "rules.mjs"), "// changed\n");
  fs.rmSync(origin, { recursive: true, force: true });
  const r = hookRun("guard-bash", C, "echo one");
  assert.equal(r.d, "deny", r.reason);
  assert.match(r.reason, /rules\.mjs/);
  assert.match(r.reason, /not confirmed by the remote/);
});

// ---- Loops and the budget are covered by the round-6 suite; the remote questions by gate-round6-3429.test.mjs ----
