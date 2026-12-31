// Tests of issue 3431 (US-QG-07): a repository with more than 100 linked worktrees is judged by the Bash gate within the hook's time limit
// (20 s, .claude/settings.json), with at most two git processes per watched worktree, and a changed gate file in any of them still
// blocks. A detached worktree has no branch, and its gate check still works. Real git in a temporary repository, removed when its test
// ends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("./run.mjs", import.meta.url));
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);
const HOOK_LIMIT_MS = 20000;
const MANY = 101;
let traces = 0;

const git = (cwd, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd,
    env: ENV,
    stdio: "ignore",
    encoding: "utf8",
  });

// A repository on main with gate files, origin/dev at main, and `count` linked worktrees .worktrees/w1 … w<count>, all at main.
function repo(t, count) {
  const root = mkdtempSync(join(tmpdir(), "gate-worktrees-3431-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "Makefile"), "all:\n");
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n");
  mkdirSync(join(root, ".claude/hooks"), { recursive: true });
  writeFileSync(join(root, ".claude/hooks/rules.test.mjs"), "// test\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "init"]);
  git(root, ["update-ref", "refs/remotes/origin/dev", "HEAD"]);
  for (let i = 1; i <= count; i++)
    git(root, ["worktree", "add", "-q", "-b", `w${i}`, join(root, `.worktrees/w${i}`), "main"]);
  return root;
}

// One hook call. `gitCalls` counts the git processes it started (GIT_TRACE into a file of its own in the repository's git folder).
function call(event, root, command = "pnpm test") {
  traces += 1;
  const trace = join(root, ".git", `trace-${traces}.log`);
  const started = Date.now();
  const result = spawnSync("node", [HOOK, event], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: root,
      tool_input: { command },
      transcript_path: "/x/projects/p/main.jsonl",
    }),
    env: { ...ENV, CLAUDE_PROJECT_DIR: root, GIT_TRACE: trace },
    encoding: "utf8",
    timeout: HOOK_LIMIT_MS * 2,
  });
  const ms = Date.now() - started;
  assert.equal(result.status, 0, `${event} exits 0: ${result.stderr}`);
  assert.equal(result.stderr, "", event);
  const out = result.stdout === "" ? null : JSON.parse(result.stdout);
  const gitCalls = existsSync(trace)
    ? readFileSync(trace, "utf8")
        .split("\n")
        .filter((line) => /trace: built-in: git /.test(line)).length
    : 0;
  return { ms, gitCalls, out: out?.hookSpecificOutput ?? out };
}

// The first Bash calls verify the fresh worktrees (the stored state is written on the first of them).
function warm(root) {
  call("guard-bash", root);
  call("guard-bash", root);
}

test(`US-QG-07, issue 3431: with ${MANY} linked worktrees a Bash command is judged within the hook time limit and with two git calls per worktree`, (t) => {
  const root = repo(t, MANY);
  warm(root);
  const steady = call("guard-bash", root);
  assert.equal(steady.out, null, "no gate file changed, the command passes");
  assert.ok(
    steady.ms < HOOK_LIMIT_MS,
    `the steady check takes ${steady.ms} ms, the hook limit is ${HOOK_LIMIT_MS} ms`,
  );
  // Watched folders: the main checkout and the linked worktrees. Two git calls each (the repository and the gate file listing), one list.
  const watched = MANY + 1;
  assert.ok(
    steady.gitCalls <= 2 * watched + 10,
    `the steady check starts ${steady.gitCalls} git processes for ${watched} worktrees`,
  );
  const after = call("after-bash", root);
  assert.equal(after.out, null, "the after-bash check finds no change");
  assert.ok(
    after.ms < HOOK_LIMIT_MS,
    `the after-bash check takes ${after.ms} ms, the hook limit is ${HOOK_LIMIT_MS} ms`,
  );
});

test(`US-QG-07, issue 3431: a changed gate file in the last of ${MANY} linked worktrees still blocks the next Bash command`, (t) => {
  const root = repo(t, MANY);
  warm(root);
  writeFileSync(join(root, `.worktrees/w${MANY}/Makefile`), "all:\nevil:\n");
  const { out } = call("guard-bash", root);
  assert.notEqual(out, null, "the changed Makefile is refused");
  assert.match(JSON.stringify(out), new RegExp(`\\.worktrees/w${MANY}/Makefile`));
});

test("US-QG-07, issue 3431: a detached linked worktree has no branch and its gate file still blocks", (t) => {
  const root = repo(t, 3);
  warm(root);
  git(join(root, ".worktrees/w2"), ["checkout", "-q", "--detach"]);
  writeFileSync(join(root, ".worktrees/w2/Makefile"), "all:\nevil:\n");
  const { out } = call("guard-bash", root);
  assert.notEqual(out, null, "the changed Makefile of the detached worktree is refused");
  assert.match(JSON.stringify(out), /\.worktrees\/w2\/Makefile/);
});

// Round 2 of issue 3431: a git failure while the gate list of a live worktree is read is a failed check, never an empty list.
test("US-QG-07, issue 3431: a linked worktree whose gate listing fails blocks the Bash command and the after-bash check; it does not drop out", (t) => {
  const root = repo(t, 3);
  warm(root);
  // A corrupt index makes `git ls-files` fail in w2, while `git rev-parse` in the same folder still answers.
  writeFileSync(join(root, ".git/worktrees/w2/index"), "not an index\n");
  const before = call("guard-bash", root);
  assert.equal(before.out?.permissionDecision, "deny", JSON.stringify(before.out));
  const after = call("after-bash", root);
  assert.equal(after.out?.decision, "block", JSON.stringify(after.out));
});

test("US-QG-07, issue 3431: a linked worktree removed from disk drops out and blocks nothing (issue 2578)", (t) => {
  const root = repo(t, 3);
  warm(root);
  rmSync(join(root, ".worktrees/w2"), { recursive: true, force: true });
  const { out } = call("guard-bash", root);
  assert.equal(out, null, "the removed worktree is no drift, the command passes");
});

test("US-QG-07, issue 3431: a live linked worktree whose gate files are all gone blocks; an empty listing is no drop-out", (t) => {
  const root = repo(t, 3);
  warm(root);
  rmSync(join(root, ".worktrees/w2/Makefile"));
  rmSync(join(root, ".worktrees/w2/.claude/hooks/rules.test.mjs"));
  const { out } = call("guard-bash", root);
  assert.notEqual(out, null, "the deleted gate files of w2 are refused");
  assert.match(JSON.stringify(out), /\.worktrees\/w2\/Makefile/);
});
