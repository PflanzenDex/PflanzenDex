// Tests of issue 2893 (US-QG-07). First: a fresh worktree cut from an older dev (dev moved after the claim) is verified when every
// gate file equals its blob in the merge base of HEAD and origin/dev. A dirty gate file or a gate change of the branch still blocks.
// Second: `git merge origin/dev` in a linked worktree passes the Bash guard, also for a subagent, and so does
// `git merge --ff-only origin/dev` in the main checkout on dev (issue 3095) and, from any folder,
// `cd <linked worktree> && git merge --no-edit origin/dev` (issue 3150); any other merge keeps the old answer.
// Real git and temporary repositories for the first part, pure functions for the second.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bashGateWrite } from "./bash-writes.mjs";

const HOOK = fileURLToPath(new URL("./run.mjs", import.meta.url));
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);

const git = (root, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd: root,
    env: ENV,
    stdio: "ignore",
  });

function repo(t) {
  const root = mkdtempSync(join(tmpdir(), "gate-merge-base-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  t.after(() => rmSync(`${root}-origin.git`, { recursive: true, force: true }));
  git(root, ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "Makefile"), "all:\n");
  writeFileSync(join(root, ".gitignore"), ".worktrees/\n");
  mkdirSync(join(root, ".claude/hooks"), { recursive: true });
  writeFileSync(join(root, ".claude/hooks/rules.test.mjs"), "// test\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "init"]);
  // Round 6 (fixture): a real origin beside the checkout; origin/dev is fetched from it and the hook seals it on its first call.
  git(root, ["init", "-q", "--bare", `${root}-origin.git`]);
  git(root, ["remote", "add", "origin", `${root}-origin.git`]);
  publishDev(root, "HEAD");
  return root;
}

/** Round 6 (fixture): origin/dev becomes `ref` (a commit of the checkout), as after a merge into dev: push it and fetch it. */
function publishDev(root, ref) {
  git(root, ["push", "-q", "origin", `${ref}:refs/heads/dev`]);
  git(root, ["fetch", "-q", "origin"]);
}

function call(root, command = "pnpm test", who = {}) {
  const result = spawnSync("node", [HOOK, "guard-bash"], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: root,
      tool_input: { command },
      transcript_path: "/x/projects/p/main.jsonl",
      ...who,
    }),
    env: { ...ENV, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
  });
  assert.equal(result.stderr, "");
  return result.stdout === "" ? null : JSON.parse(result.stdout).hookSpecificOutput;
}

// The first call of a repository stores its state; the second must pass.
const baseline = (root) => {
  call(root);
  assert.equal(call(root), null, "the stored state of the main checkout");
};

// A fresh worktree from origin/dev with a claim commit (no gate file); then dev moves on and changes the Makefile.
function claimedThenDevMoves(root, name) {
  const folder = join(root, ".worktrees", name);
  git(root, ["worktree", "add", "-q", "-b", `fix/${name}`, folder, "origin/dev"]);
  writeFileSync(join(folder, "handoff.md"), "claim\n");
  git(folder, ["add", "-A"]);
  git(folder, ["commit", "-q", "-m", "claim"]);
  const side = join(root, ".worktrees", `dev-${name}`);
  git(root, ["worktree", "add", "-q", "-b", `side-${name}`, side, "origin/dev"]);
  writeFileSync(join(side, "Makefile"), `all:\n${name}:\n`);
  git(side, ["commit", "-q", "-am", "dev change"]);
  publishDev(root, `side-${name}`);
  git(root, ["worktree", "remove", "--force", side]);
  return folder;
}

test("US-QG-07, issue 2893: a fresh worktree cut from an older dev passes on its first Bash call", (t) => {
  const root = repo(t);
  baseline(root);
  claimedThenDevMoves(root, "a");
  assert.equal(call(root), null, "the gate files equal the merge base with origin/dev");
});

test("US-QG-07, issue 2893: a fresh worktree from an older dev with an uncommitted gate change blocks", (t) => {
  const root = repo(t);
  baseline(root);
  const folder = claimedThenDevMoves(root, "b");
  writeFileSync(join(folder, "Makefile"), "all:\nevil:\n");
  assert.equal(call(root)?.permissionDecision, "deny");
});

test("US-QG-07, issue 2893: a fresh worktree whose branch commits a gate change blocks", (t) => {
  const root = repo(t);
  baseline(root);
  const folder = claimedThenDevMoves(root, "c");
  writeFileSync(join(folder, "Makefile"), "all:\nbranch:\n");
  git(folder, ["commit", "-q", "-am", "gate change"]);
  assert.equal(call(root)?.permissionDecision, "deny");
});

// The Bash guard, pure: a main checkout at /repo and one linked worktree at /repo/.worktrees/x.
const isGate = (p) => p === "/repo/Makefile" || p === "/repo/.worktrees/x/Makefile";
const LINKED = ["/repo/.worktrees/x"];
const verdict = (command, cwd, subagent = true) =>
  bashGateWrite(command, cwd, isGate, {
    subagent,
    linkedWorktrees: LINKED,
    readScript: () => "",
  });

test("US-QG-07, issue 2893: git merge origin/dev in a linked worktree passes, also for a subagent", () => {
  for (const command of [
    "git merge origin/dev",
    "git merge --no-edit origin/dev",
    "git merge --ff-only origin/dev",
    "git merge -q --no-ff --no-edit origin/dev",
    "git fetch origin dev && git merge --no-edit origin/dev",
    "cd /repo/.worktrees/x && git merge origin/dev",
  ])
    assert.equal(verdict(command, "/repo/.worktrees/x"), null, command);
  assert.equal(verdict("git merge origin/dev", "/repo/.worktrees/x/app"), null, "a subfolder");
});

test("US-QG-07, issue 2893: every other merge keeps the old answer (a subagent is refused)", () => {
  for (const [command, cwd] of [
    ["git merge origin/dev", "/repo"],
    ["git merge origin/main", "/repo/.worktrees/x"],
    ["git merge fix/other", "/repo/.worktrees/x"],
    ["git merge origin/dev fix/other", "/repo/.worktrees/x"],
    ["git merge -s ours origin/dev", "/repo/.worktrees/x"],
    ["git merge -X theirs origin/dev", "/repo/.worktrees/x"],
    ["git merge $REF", "/repo/.worktrees/x"],
    ["git -C /repo merge origin/dev", "/repo/.worktrees/x"],
    ["cd /repo && git merge origin/dev", "/repo/.worktrees/x"],
    ["git merge origin/dev", "/elsewhere"],
    ["git pull origin dev", "/repo/.worktrees/x"],
  ])
    assert.equal(verdict(command, cwd)?.decision, "deny", command);
  assert.equal(verdict("git merge origin/main", "/repo/.worktrees/x", false)?.decision, "ask");
});

// Issue 3150: the shell of a subagent starts each call in the main checkout, so the merge comes with the `cd` in one command.
const INTO = "git merge --no-edit origin/dev";

test("US-QG-07, issue 3150: a subagent merges origin/dev into a linked worktree from the main checkout", () => {
  for (const cwd of ["/repo", "/repo/app", "/elsewhere", "/repo/.worktrees/x"])
    assert.equal(verdict(`cd /repo/.worktrees/x && ${INTO}`, cwd), null, cwd);
});

test("US-QG-07, issue 3150: every other cd and merge from the main checkout keeps the old answer", () => {
  for (const command of [
    `cd /repo && ${INTO}`,
    `cd /repo/.worktrees/y && ${INTO}`, // no worktree of this repository
    `cd /repo/.worktrees/x/.. && ${INTO}`,
    `cd .worktrees/x && ${INTO}`,
    `cd $DIR && ${INTO}`,
    `cd /repo/.worktrees/* && ${INTO}`,
    `cd /repo/.worktrees/x; ${INTO}`, // the merge would run in the main checkout after a cd that fails
    `cd /repo/.worktrees/x || ${INTO}`,
    `cd /repo/.worktrees/x\n${INTO}`,
    "cd /repo/.worktrees/x && git merge --no-edit origin/main",
    "cd /repo/.worktrees/x && git merge --no-edit fix/other",
    "cd /repo/.worktrees/x && git merge -s ours --no-edit origin/dev",
    `cd /repo/.worktrees/x && ${INTO} fix/other`,
    `cd /repo/.worktrees/x && cd /repo && ${INTO}`,
    `cd /repo/.worktrees/x && ${INTO} && git checkout origin/main -- .`,
    `git switch fix/other && cd /repo/.worktrees/x && ${INTO}`,
  ])
    assert.equal(verdict(command, "/repo")?.decision, "deny", command);
});

test("US-QG-07, issue 3150: the hook knows the linked worktrees of the repository", (t) => {
  const root = repo(t);
  baseline(root);
  const folder = claimedThenDevMoves(root, "d");
  const merge = (into) => call(root, `cd ${into} && ${INTO}`, { agent_id: "lead-1" });
  assert.equal(merge(folder), null, "the linked worktree");
  assert.equal(merge(root)?.permissionDecision, "deny", "the main checkout");
});

// Issue 3095: a ticket lead brings the main checkout to the new dev after its merge. `mainOnDev` is the main checkout while the
// branch dev is checked out there, and null in every other state.
const inMain = (command, cwd, mainOnDev = "/repo") =>
  bashGateWrite(command, cwd, isGate, {
    subagent: true,
    linkedWorktrees: LINKED,
    mainOnDev,
    readScript: () => "",
  });

const FETCH = "git fetch origin refs/heads/dev";
const MERGE = "git merge --ff-only FETCH_HEAD";

test("US-QG-07, issue 3095: a subagent fast-forwards the main checkout on dev to the fetched dev", () => {
  for (const [command, cwd] of [
    [`${FETCH} && ${MERGE}`, "/repo"],
    [`git fetch -q origin refs/heads/dev && ${MERGE}`, "/repo"],
    [`cd /repo && ${FETCH} && ${MERGE}`, "/repo/.worktrees/x"],
  ])
    assert.equal(inMain(command, cwd), null, command);
});

test("US-QG-07, issue 3095: every other merge in the main checkout is refused for a subagent", () => {
  for (const [command, cwd] of [
    ["git merge origin/dev", "/repo"],
    ["git merge --ff-only origin/dev", "/repo"],
    [MERGE, "/repo"],
    [`git fetch origin dev && ${MERGE}`, "/repo"], // git takes a remote tag `dev` before the branch
    [`git fetch origin refs/tags/dev && ${MERGE}`, "/repo"],
    [`git fetch origin refs/heads/fix/other && ${MERGE}`, "/repo"],
    [`${FETCH} refs/heads/fix/other && ${MERGE}`, "/repo"],
    [`git fetch . refs/heads/dev && ${MERGE}`, "/repo"],
    [`git -c remote.origin.url=/x fetch origin refs/heads/dev && ${MERGE}`, "/repo"],
    [`${FETCH} && git merge --ff-only origin/dev`, "/repo"],
    [`${FETCH} && git merge FETCH_HEAD`, "/repo"],
    [`${FETCH} && ${MERGE} fix/other`, "/repo"],
    [`${FETCH}; ${MERGE}`, "/repo"],
    [`${FETCH}\n${MERGE}`, "/repo"],
    [`git switch fix/other && ${FETCH} && ${MERGE}`, "/repo"],
    ["git pull --ff-only origin dev", "/repo"],
    [`cd /elsewhere && ${FETCH} && ${MERGE}`, "/repo"],
    [`cd $DIR && ${FETCH} && ${MERGE}`, "/repo"],
    [`${FETCH} && ${MERGE}`, "/repo/.worktrees/x"],
    [`${FETCH} && ${MERGE}`, "/elsewhere"],
  ])
    assert.equal(inMain(command, cwd)?.decision, "deny", command);
  assert.equal(
    inMain(`${FETCH} && ${MERGE}`, "/repo", null)?.decision,
    "deny",
    "the main checkout is not on dev",
  );
});

test("US-QG-07, issue 3095: the hook reads the branch of the main checkout (dev passes; another branch and a detached HEAD do not)", (t) => {
  const root = repo(t);
  baseline(root);
  const merge = () => call(root, `${FETCH} && ${MERGE}`, { agent_id: "lead-1" });
  assert.equal(merge()?.permissionDecision, "deny", "the branch main");
  git(root, ["checkout", "-q", "-b", "dev"]);
  assert.equal(merge(), null, "the branch dev");
  git(root, ["checkout", "-q", "--detach"]);
  assert.equal(merge()?.permissionDecision, "deny", "a detached HEAD");
});
