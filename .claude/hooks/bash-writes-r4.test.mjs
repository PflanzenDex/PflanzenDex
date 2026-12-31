// Round 6 tests of the Bash gate judge (US-QG-07, issue 3429): the origin/dev names and the remote settings (finding 1; the round-6
// denylist is removed, the sealed origin record decides it, see the first test below), a name that changed out of sight (finding 2), a
// link made within the command (finding 3), a merge folder with odd characters (finding 4), loops with a changing file name, which keep
// the live answer (the owner's loop exception of 2026-12-31 is dropped), and the short `git pull --ff-only origin dev`, which stays
// asked (owner decision 2026-12-31).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashGateWrite } from "./bash-writes.mjs";

const isGate = (p) => p === "/repo/Makefile" || p.startsWith("/repo/.claude/");

// The verdict for a command in a folder, with the rules of run.mjs: a text that a shell runs is judged by the same rules in the folder it runs in.
function verdictIn(command, cwd = "/repo", extra = {}) {
  const opts = {
    readScript: () => "",
    checkouts: ["/repo", "/repo/.worktrees/x"],
    linkedWorktrees: ["/repo/.worktrees/x"],
    mainCheckout: "/repo",
    realPath: (p) => p,
    gatePaths: ["/repo/.claude/hooks/rules.mjs"],
    ...extra,
  };
  const judgeWritten = (text, dir) =>
    bashGateWrite(text, dir ?? cwd, isGate, { ...opts, judgeWritten });
  return bashGateWrite(command, cwd, isGate, { ...opts, judgeWritten });
}
const asks = (command, cwd, extra) =>
  assert.notEqual(verdictIn(command, cwd, extra), null, `expected an ask: ${command}`);
const passes = (command, cwd, extra) =>
  assert.equal(verdictIn(command, cwd, extra), null, `expected no ask: ${command}`);

// Round 6 (M3): the round-4 denylist of ref, remote and git-environment writes is removed, because a moved local ref, a changed origin URL
// or a forged packed ref no longer excuse a gate file: the sealed origin record decides, and gate-round6-3429.test.mjs proves it (the
// forge cases). Expectation changes on purpose, each from "asks" to "keeps the live answer" (the live hook has none of these checks):
//   - the ref and remote writes of this test (was: asks, round 4 finding 1);
//   - the writes to git's own files of the next test (was: asks, round 4 finding 1);
//   - the git environment variables of the test after it (was: asks, round 4 finding 1).
// The round-4 line `cd … && git fetch … && git merge origin/dev` is no longer asserted here: a merge is judged by the command rules
// (rules.mjs), not by this writes judge; the merge cases are in the merge tests and the spec lines of issue 3430.
test("US-QG-07, issue 3429 (round 6, M3): ref and remote writes keep the live answer, the sealed origin record decides the excuse", () => {
  for (const command of [
    "git update-ref refs/remotes/origin/dev HEAD",
    "git update-ref refs/heads/evil HEAD",
    "git tag origin/dev HEAD",
    "git tag -f origin/dev HEAD",
    "git branch origin/dev HEAD",
    "git symbolic-ref refs/remotes/origin/dev refs/heads/evil",
    "git remote set-url origin /tmp/evil",
    "git remote add origin /tmp/evil",
    "git config remote.origin.fetch '+refs/heads/evil:refs/remotes/origin/dev'",
    "git -c remote.origin.url=/tmp/evil fetch origin",
    "git fetch origin +refs/heads/evil:refs/remotes/origin/dev",
    "git fetch origin refs/heads/evil:refs/remotes/origin/dev",
  ]) {
    passes(command, "/repo");
  }
});

test("US-QG-07, issue 3429: reads of the refs and remotes, and the other tags and branches, do not ask", () => {
  for (const command of [
    "git fetch origin",
    "git tag v1 HEAD",
    "git branch -a",
    "git remote -v",
    "git remote show origin",
    "git remote get-url origin",
    "git config user.name x",
    "git status",
    "git log --oneline -3",
  ]) {
    passes(command, "/repo");
  }
});

// Round 6 (M3), expectation change on purpose (was: asks): a write to git's own files and the git environment variables keep the live
// answer. Git's files are not gate files, and the origin record (sealed, see gate-round6-3429.test.mjs) is what a forged file cannot move.
test("US-QG-07, issue 3429 (round 6, M3): writes to git's own files and git environment variables keep the live answer", () => {
  for (const command of [
    "echo x >> /repo/.git/config",
    "printf '%s\\n' x > /repo/.git/packed-refs",
    "echo ref > /repo/.git/refs/remotes/origin/dev",
    "echo x > /repo/.git/worktrees/x/HEAD",
    "GIT_DIR=/tmp/x git fetch origin",
    "export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.fetch",
    "GIT_CONFIG_GLOBAL=/tmp/g git status",
    "GIT_INDEX_FILE=/tmp/i git add -A",
  ]) {
    passes(command, "/repo");
  }
});

test("US-QG-07, issue 3429: a name that changes out of sight does not keep its old value in a write (finding 2)", () => {
  // `{S}>` sets S to a descriptor number; the write then goes to `<n>/rules.mjs` in the folder of the command.
  asks(`S=/tmp/x && true {S}>/tmp/q && echo e > "$S/rules.mjs"`, "/repo/.claude/hooks");
  // A heredoc body runs its arithmetic: `$((S=5))` sets S to 5.
  asks(`S=/tmp/x && true <<E && echo e > "$S/rules.mjs"\n$((S=5))\nE`, "/repo/.claude/hooks");
  // `[[ … -eq … ]]` evaluates its operands as arithmetic, so the operand `S=5` assigns S.
  asks(
    `S=/tmp/x && e=$(cat /tmp/f) && [[ $e -eq 5 ]] && echo e > "$S/rules.mjs"`,
    "/repo/.claude/hooks",
  );
  // A plain literal name still resolves, so the ordinary case keeps passing.
  passes(`S=/tmp/x && echo e > "$S/a.md"`, "/repo/.claude/hooks");
});

test("US-QG-07, issue 3429: a link made within the command (mv, cp -a, rsync, tar, ln) does not keep a name's resolved folder (finding 3)", () => {
  asks(`S=/tmp/x && mv /tmp/l /tmp/x && echo e > "$S/rules.mjs"`, "/repo/.claude/hooks");
  asks(`S=/tmp/x && cp -a /tmp/l /tmp/x && echo e > "$S/rules.mjs"`, "/repo/.claude/hooks");
  asks(`S=/tmp/x && rsync -a /tmp/l /tmp/x && echo e > "$S/rules.mjs"`, "/repo/.claude/hooks");
  asks(`S=/tmp/x && tar -xf /tmp/a.tar -C /tmp && echo e > "$S/rules.mjs"`, "/repo/.claude/hooks");
  asks(
    `S=/tmp/x; ln -s /repo/.claude/hooks /tmp/x; echo e > "$S/rules.mjs"`,
    "/repo/.claude/hooks",
  );
});

test("US-QG-07, issue 3429: a merge of origin/dev in a folder with a substitution or a space asks (finding 4)", () => {
  asks("git -C /repo/.worktrees/x$(id) merge origin/dev", "/repo");
  asks(
    "git -C /repo/.worktrees/x$(id) fetch origin refs/heads/dev && git -C /repo/.worktrees/x$(id) merge --ff-only FETCH_HEAD",
    "/repo",
  );
  asks("cd /repo/.worktrees/x$(id) && git merge origin/dev", "/repo");
});

test("US-QG-07, issue 3429: a merge into a linked worktree whose folder name holds a `$` asks, as the shell expands that name (finding 4)", () => {
  // The raw text equals the folder of a linked worktree, but the shell runs `/repo/.worktrees/$y` as `/repo/.worktrees/`.
  const linked = {
    linkedWorktrees: ["/repo/.worktrees/$y"],
    checkouts: ["/repo", "/repo/.worktrees/$y"],
  };
  asks("git -C /repo/.worktrees/$y merge origin/dev", "/repo", linked);
  asks("cd /repo/.worktrees/$y && git merge origin/dev", "/repo", linked);
  asks(
    "git -C /repo/.worktrees/$y fetch origin && git -C /repo/.worktrees/$y merge origin/dev",
    "/repo",
    linked,
  );
});

test("US-QG-07, issue 3429: a loop that writes to a changing file name keeps the live answer and asks", () => {
  asks("for i in 1 2 3; do echo x > /tmp/scratch/loop/i$i.txt; done", "/repo");
  asks("for i in 1 2 3; do echo x > /tmp/scratch/loop/i${i}.txt; done", "/repo");
  asks("for i in 1 2 3; do printf x > /tmp/scratch/loop/i$i.txt; done", "/repo");
});

test("US-QG-07, issue 3151: a loop that writes a fixed name in a literal folder keeps the live answer and passes", () => {
  passes("for f in /tmp/scratch/loop/a /tmp/scratch/loop/b; do echo x > $f; done", "/repo");
});

test("US-QG-07, issue 3429: a loop with a changing file name asks when its words, folder or writer are not literal, as the live hook does", () => {
  asks("for i in 1 2 3; do echo x > /tmp/scratch/../loop/i$i.txt; done", "/repo");
  asks("for i in a/b c; do echo x > /tmp/scratch/loop/i$i.txt; done", "/repo");
  asks("for i in *; do echo x > /tmp/scratch/loop/i$i.txt; done", "/repo");
  asks("for i in $(ls); do echo x > /tmp/scratch/loop/i$i.txt; done", "/repo");
  asks("for i in 1 2 3; do echo x > /repo/app/i$i.txt; done", "/repo");
  asks("for i in 1 2 3; do echo x > $D/i$i.txt; done", "/repo");
  asks("for i in 1 2 3; do echo x | tee /tmp/scratch/loop/i$i.txt >/dev/null; done", "/repo");
});

test("US-QG-07, issue 3429 (owner decision 2026-12-31): the short form `git pull --ff-only origin dev` stays asked in a linked worktree", () => {
  // Real git: a local tag `dev` wins the fetch of `origin dev` (FETCH_HEAD is the tag commit), so the form cannot be loosened.
  asks("cd /repo/.worktrees/x && git pull --ff-only origin dev", "/repo/.worktrees/x");
  asks("git pull --ff-only origin dev", "/repo/.worktrees/x");
});

test("US-QG-07, issue 3430: the full name `git pull --ff-only origin refs/heads/dev` passes in a linked worktree", () => {
  passes("cd /repo/.worktrees/x && git pull --ff-only origin refs/heads/dev", "/repo/.worktrees/x");
});
