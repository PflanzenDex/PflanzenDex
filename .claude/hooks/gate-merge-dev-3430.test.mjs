// Tests of issue 3430 (US-QG-07): the whole commands that bring origin/dev into a linked worktree pass the Bash guard, also for a
// subagent that starts in the main checkout: `git merge` with plain options, after an optional fetch of origin, and `git pull
// --ff-only` of dev, with `cd <worktree> &&` or `git -C <worktree>`. Every other form keeps its old answer. The after-bash layer still
// blocks a gate file that differs from origin/dev after such a merge (real git, a temporary repository, removed when its test ends).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bashGateWrite } from "./bash-writes.mjs";

const HOOK = fileURLToPath(new URL("./run.mjs", import.meta.url));
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

const isGate = (p) => p === "/repo/Makefile" || p === "/repo/.worktrees/x/Makefile";
const LINKED = ["/repo/.worktrees/x"];
const verdict = (command, cwd) =>
  bashGateWrite(command, cwd, isGate, {
    subagent: true,
    linkedWorktrees: LINKED,
    readScript: () => "",
  });

const WT = "/repo/.worktrees/x";
const FORMS = [
  `cd ${WT} && git merge origin/dev`,
  `cd ${WT} && git merge --no-edit origin/dev`,
  `cd ${WT} && git merge --ff-only -q origin/dev`,
  `cd ${WT} && git merge -q --no-ff --no-edit origin/dev`,
  `cd ${WT} && git fetch origin && git merge --no-edit origin/dev`,
  `cd ${WT} && git fetch -q origin && git merge --ff-only origin/dev`,
  `cd ${WT} && git fetch origin refs/heads/dev && git merge --no-edit origin/dev`,
  `cd ${WT} && git fetch -q origin refs/heads/dev && git merge -q origin/dev`,
  `cd ${WT} && git pull --ff-only origin refs/heads/dev`,
  `cd ${WT} && git pull --ff-only -q origin refs/heads/dev`,
  `git -C ${WT} merge origin/dev`,
  `git -C ${WT} merge --ff-only origin/dev`,
  `git -C ${WT} fetch origin && git -C ${WT} merge origin/dev`,
  `git -C ${WT} fetch -q origin refs/heads/dev && git -C ${WT} merge --no-edit origin/dev`,
  `git -C ${WT} pull --ff-only origin refs/heads/dev`,
];

test("US-QG-07, issue 3430: the merge and dev-pull forms in a linked worktree pass for a subagent from the main checkout", () => {
  for (const command of FORMS) {
    assert.equal(verdict(command, "/repo"), null, command);
    assert.equal(verdict(command, WT), null, `${command} (from the worktree)`);
  }
});

test("US-QG-07, issue 3430: every other form keeps its old answer (a subagent is refused)", () => {
  for (const command of [
    `cd ${WT} && git pull origin refs/heads/dev`, // a plain pull
    `cd ${WT} && git pull --rebase origin refs/heads/dev`,
    `cd ${WT} && git pull --ff-only origin dev`, // the short name, which a remote tag can take
    `cd ${WT} && git pull --ff-only fix/other refs/heads/dev`,
    `cd ${WT} && git pull --ff-only origin refs/heads/main`,
    `cd ${WT} && git pull --ff-only upstream refs/heads/dev`,
    `cd ${WT} && git pull --ff-only origin refs/heads/dev && git checkout -- Makefile`,
    `cd ${WT} && git merge -s ours origin/dev`,
    `cd ${WT} && git merge -X theirs origin/dev`,
    `cd ${WT} && git merge origin/dev fix/other`,
    `cd ${WT} && git fetch origin refs/heads/main && git merge origin/dev`,
    `cd ${WT} && git fetch upstream && git merge origin/dev`,
    `cd ${WT} && git fetch origin && git merge origin/dev && git checkout -- Makefile`,
    `cd ${WT} && git merge origin/dev; git checkout -- Makefile`,
    `cd ${WT} && git -C /repo merge origin/dev`,
    `git -C ${WT} fetch origin && git merge origin/dev`,
    `git -C ${WT} merge origin/dev -- Makefile`,
    `git -C /repo/.worktrees/y merge origin/dev`,
    `cd /repo/.worktrees/y && git merge origin/dev`,
  ])
    assert.equal(verdict(command, "/repo")?.decision, "deny", command);
});

// The real git layer: a linked worktree from main, origin/dev one commit ahead (it changes the Makefile).
const git = (root, args, stdio = "ignore") =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd: root,
    env: ENV,
    stdio,
    encoding: "utf8",
  });

function repo(t) {
  const root = mkdtempSync(join(tmpdir(), "gate-merge-dev-3430-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  t.after(() => rmSync(`${root}-origin.git`, { recursive: true, force: true }));
  git(root, ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "Makefile"), "all:\n");
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n");
  mkdirSync(join(root, ".claude/hooks"), { recursive: true });
  writeFileSync(join(root, ".claude/hooks/rules.test.mjs"), "// test\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "init"]);
  // origin/dev: a commit on a side branch that changes the Makefile; the checked-out branch stays at main.
  git(root, ["checkout", "-q", "-b", "side"]);
  writeFileSync(join(root, "Makefile"), "all:\nnew:\n");
  git(root, ["commit", "-q", "-am", "dev change"]);
  // Round 6 (fixture): a real origin beside the checkout; origin/dev is fetched from it and the hook seals it on its first call.
  git(root, ["init", "-q", "--bare", `${root}-origin.git`]);
  git(root, ["remote", "add", "origin", `${root}-origin.git`]);
  git(root, ["push", "-q", "origin", "HEAD:refs/heads/dev"]);
  git(root, ["fetch", "-q", "origin"]);
  git(root, ["checkout", "-q", "main"]);
  return root;
}

function call(event, root, command = "pnpm test") {
  const result = spawnSync("node", [HOOK, event], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: root,
      tool_input: { command },
      transcript_path: "/x/projects/p/main.jsonl",
    }),
    env: { ...ENV, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
  });
  // Round 6 (fault of the helper): a crash that exits non-zero must fail, not read as "no answer" (an empty stdout passes here).
  assert.equal(result.status, 0, `${event} exits 0: ${result.stderr}`);
  assert.equal(result.stderr, "", event);
  if (result.stdout === "") return null;
  const parsed = JSON.parse(result.stdout);
  return parsed.hookSpecificOutput ?? parsed;
}

// The first calls of a repository without origin/dev are refused once and store the state (as gate-origin-dev does).
function baseline(root) {
  call("guard-bash", root);
  call("guard-bash", root);
}

// A linked worktree at main is merged with origin/dev by the command that `commandOf` builds for its folder, and the command is
// then run by git; after that the Makefile is written differently from origin/dev. Returns the after-bash answer.
function mergedThenWritten(t, commandOf) {
  const root = repo(t);
  baseline(root);
  const folder = join(root, ".worktrees/x");
  git(root, ["worktree", "add", "-q", "-b", "fix/x", folder, "main"]);
  assert.equal(call("guard-bash", root), null, "the fresh worktree is verified");
  const command = commandOf(folder);
  assert.equal(call("guard-bash", root, command), null, "the merge passes the Bash guard");
  git(root, ["-C", folder, "merge", "-q", "--no-edit", "origin/dev"]);
  assert.equal(readFileSync(join(folder, "Makefile"), "utf8"), "all:\nnew:\n", "merged");
  writeFileSync(join(folder, "Makefile"), "all:\nevil:\n");
  return call("after-bash", root, command);
}

test("US-QG-07, issue 3430: after `cd <worktree> && git merge origin/dev`, a gate file that differs from origin/dev still blocks at after-bash", (t) => {
  const out = mergedThenWritten(t, (folder) => `cd ${folder} && git merge --no-edit origin/dev`);
  assert.equal(out?.decision, "block", JSON.stringify(out));
  assert.match(out.reason, /Makefile/);
});

test("US-QG-07, issue 3430: after `git -C <worktree> merge origin/dev`, a gate file that differs from origin/dev still blocks at after-bash", (t) => {
  const out = mergedThenWritten(t, (folder) => `git -C ${folder} merge origin/dev`);
  assert.equal(out?.decision, "block", JSON.stringify(out));
  assert.match(out.reason, /Makefile/);
});
