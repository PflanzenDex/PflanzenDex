// Lists the linked worktrees under <main checkout>/.worktrees/ whose work is merged, and with APPLY=1 removes them (issue 3431).
// `make merge` removes the merged branch's worktree by the same rules, without the quiet hours (issue 2329; cleanMergedWorktree).
// `make worktree-clean` runs it in app/. A worktree is removed only when:
// its branch has a pull request that is MERGED, its HEAD is that pull request's head commit (nothing after the merge), and it has
// no uncommitted or untracked change and no ignored file beyond the rebuildable ones (REBUILDABLE), because git deletes ignored
// files such as .env.local or a database dump without a word. The removal is `git worktree remove` without --force; the branch goes with
// `git update-ref -d`, which git refuses when its tip is no longer that merged head. A worktree that may still be in use (merged
// less than QUIET_HOURS ago, or the working directory of a running process) or that holds another worktree is kept. The main checkout, the worktree the command runs in, a locked, detached, missing or
// unreadable worktree, and a worktree with no merged pull request are always kept, with the reason printed. Only APPLY=1
// removes; any other value lists. `make db-prune` then removes the test database of each removed worktree (it keeps a database while its worktree is
// live, so it runs after the removal, not before).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { isEntryPoint } from "../../check/shared/entry-point.mjs";
import { decideOne, parseWorktreeList } from "./worktree-clean.rules.mjs";

// The whole run. `git(args, cwd)` returns stdout or throws; `gh(branch)` returns the pull requests of a branch (throws on error).
// `only` limits it to the worktree of one branch; `quietHours` replaces the rules' QUIET_HOURS.
export function clean(options) {
  const { apply, git, gh, exists, canonical, cwds, now, log, err, only, quietHours } = options;
  const entries = parseWorktreeList(git(["worktree", "list", "--porcelain"], process.cwd()));
  const main = canonical(entries[0].path);
  const current = canonical(git(["rev-parse", "--show-toplevel"], process.cwd()).trim());
  // The slow read (gh) comes first and the status last, so little time passes between the check and the removal.
  const facts = (entry) => ({
    prs: gh(entry.branch),
    head: git(["rev-parse", "HEAD"], entry.path).trim(),
    status: git(
      ["status", "--porcelain", "-z", "--untracked-files=all", "--ignored=matching"],
      entry.path,
    ),
  });
  const listed = entries.map((raw) => ({ ...raw, path: canonical(raw.path) }));
  const others = listed.map((entry) => entry.path);
  let failed = 0;
  // Each worktree is decided right before its own removal, not all of them up front.
  for (const entry of listed.filter(({ branch }) => only === undefined || branch === only)) {
    const decision = decideOne(entry, {
      quietHours,
      main,
      current,
      exists,
      facts,
      others,
      inUse: cwds(),
      now: now(),
    });
    if (decision.action === "keep") {
      log(`keep ${decision.path}: ${decision.reason}`);
      continue;
    }
    if (!apply) {
      log(`would remove ${decision.path} (${decision.branch}): ${decision.reason}`);
      continue;
    }
    try {
      git(["worktree", "remove", decision.path], main);
    } catch (error) {
      failed += 1;
      err(`not removed ${decision.path}: ${error.message.split("\n")[0]}`);
      continue;
    }
    log(`removed ${decision.path} (${decision.branch}): ${decision.reason}`);
    try {
      git(["update-ref", "-d", `refs/heads/${decision.branch}`, decision.head], main);
      log(`deleted branch ${decision.branch} (its tip is the merged head ${decision.head})`);
    } catch (error) {
      failed += 1;
      err(`branch ${decision.branch} kept: ${error.message.split("\n")[0]}`);
    }
  }
  return failed === 0 ? 0 : 1;
}

// The real git and gh: a failed command throws with its first error line. The git variables of an outer hook are dropped.
const childEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
const runGit = (args, cwd) => {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: childEnv(),
    maxBuffer: 1 << 26,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error((result.stderr || `git ${args[0]} exited ${result.status}`).trim());
  return result.stdout;
};
const runGh = (branch) => {
  const result = spawnSync(
    "gh",
    [
      "pr",
      "list",
      "--head",
      branch,
      "--state",
      "all",
      "--json",
      "number,state,headRefOid,mergedAt",
      "--limit",
      "20",
    ],
    { encoding: "utf8", env: childEnv() },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error((result.stderr || `gh pr list exited ${result.status}`).trim());
  return JSON.parse(result.stdout);
};

// The working directories of the running processes (Linux; empty where there is no /proc). Another user's process is unreadable.
const runningCwds = () => {
  if (!existsSync("/proc/self/cwd")) return [];
  return readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .flatMap((pid) => {
      try {
        return [readlinkSync(`/proc/${pid}/cwd`)];
      } catch {
        return [];
      }
    });
};

const real = {
  git: runGit,
  gh: runGh,
  exists: (p) => existsSync(p),
  canonical: (p) => (existsSync(p) ? realpathSync(p) : p),
  cwds: runningCwds,
  now: Date.now,
  log: (line) => console.log(line),
  err: (line) => console.error(line),
};

/**
 * After `make merge` merged `pr` ({ number, headRefName, headRefOid }): removes the worktree and the local branch of its head by
 * the rules above (US-DEV-08, issue 2329). A branch without a worktree goes only while its tip is the merged head. It prints what
 * it removed or why it kept it, and never throws: the merge has already happened.
 */
export function cleanMergedWorktree(pr, overrides = {}) {
  const run = { ...real, ...overrides };
  const branch = pr.headRefName;
  const log = (line) => run.log(`merge-pr: ${line}`);
  const err = (line) => run.err(`merge-pr: ${line}`);
  try {
    const entries = parseWorktreeList(run.git(["worktree", "list", "--porcelain"], process.cwd()));
    if (entries.some((entry) => entry.branch === branch)) {
      const merged = { ...pr, state: "MERGED", mergedAt: new Date(run.now()).toISOString() };
      clean({ ...run, log, err, apply: true, only: branch, quietHours: 0, gh: () => [merged] });
      return;
    }
    const ref = `refs/heads/${branch}`;
    const tip = run.git(["for-each-ref", "--format=%(objectname)", ref], process.cwd()).trim();
    if (!tip) return;
    if (tip !== pr.headRefOid) return log(`keep branch ${branch}: commits after the merged head`);
    // Not update-ref: a worktree in a rebase or bisect is listed as detached, and only `git branch` refuses to delete its branch.
    run.git(["branch", "-D", branch], process.cwd());
    log(`deleted branch ${branch} (its tip is the merged head ${pr.headRefOid})`);
  } catch (error) {
    err(`worktree and branch of ${branch} not cleaned up: ${error.message.split("\n")[0]}`);
  }
}

if (isEntryPoint(import.meta.url)) {
  try {
    process.exitCode = clean({ ...real, apply: process.env.APPLY === "1" });
  } catch (error) {
    console.error(`worktree-clean: ${error.message.split("\n")[0]}`);
    process.exitCode = 1;
  }
}
