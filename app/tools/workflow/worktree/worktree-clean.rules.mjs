// The rules of `make worktree-clean` (US-DEV-08, issue 3431): which linked worktree goes and why each other one stays. They work on
// values only; worktree-clean.mjs reads git, gh and the processes and removes.
import path from "node:path";

// The entries of `git worktree list --porcelain`, in the order git lists them (the main checkout first).
export function parseWorktreeList(porcelain) {
  const entries = [];
  let current = null;
  for (const line of porcelain.split("\n")) {
    if (line.startsWith("worktree ")) {
      current = {
        path: line.slice("worktree ".length),
        branch: null,
        detached: false,
        locked: false,
        prunable: false,
      };
      entries.push(current);
    } else if (current && line.startsWith("branch refs/heads/")) {
      current.branch = line.slice("branch refs/heads/".length);
    } else if (current && line === "detached") {
      current.detached = true;
    } else if (current && (line === "locked" || line.startsWith("locked "))) {
      current.locked = true;
    } else if (current && (line === "prunable" || line.startsWith("prunable "))) {
      current.prunable = true;
    }
  }
  return entries;
}

// The pull request that decides a branch: a merged one when there is any, else the newest listed one (null when there is none).
export function pullRequestOf(prs) {
  if (prs.length === 0) return null;
  return prs.find((pr) => pr.state === "MERGED") ?? prs[0];
}

// A lead still works in its worktree for a while after the merge (assumption: two hours are enough). `make merge` passes
// quietHours 0: whoever runs it is done with the worktree.
const QUIET_HOURS = 2;
const inside = (folder, file) => file.startsWith(folder + path.sep);

// Ignored paths that an install, a build, a test run or `make worktree` writes again. Every other ignored file keeps its worktree.
const REBUILDABLE = [
  /(^|\/)(node_modules|dist|coverage|\.vitest|\.cache|\.turbo|\.lighthouseci)\/$/,
  /^app\/packages\/e2e\/(test-results|[a-z0-9-]+-(report|shards))\/$/,
  /^app\/\.fallow\//,
  /\.tsbuildinfo$/,
  /^\.env\.worktree$/,
];

// Splits `git status --porcelain -z --ignored=matching` into the changes and the ignored paths that nothing rebuilds.
export function readStatus(porcelain) {
  const lines = porcelain.split("\0").filter(Boolean);
  const ignored = lines.filter((line) => line.startsWith("!! ")).map((line) => line.slice(3));
  return {
    changed: lines.some((line) => !line.startsWith("!! ")),
    precious: ignored.filter((file) => !REBUILDABLE.some((pattern) => pattern.test(file))),
  };
}

const keep = (entry, reason) => ({
  path: entry.path,
  branch: entry.branch,
  action: "keep",
  reason,
});

// The rules that need no look into the worktree; null when none of them keeps it.
function keepByPlace(entry, { main, current, exists, others, inUse }) {
  if (entry.path === main) return keep(entry, "the main checkout is never removed");
  if (entry.path === current)
    return keep(entry, "the worktree this command runs in is never removed");
  if (!entry.path.startsWith(path.join(main, ".worktrees") + path.sep))
    return keep(entry, "not under .worktrees/, so not this tool's");
  if (entry.locked) return keep(entry, "locked (git worktree lock)");
  if (entry.prunable || !exists(entry.path))
    return keep(entry, "folder missing (git worktree prune handles it)");
  if (entry.detached || !entry.branch)
    return keep(entry, "detached HEAD: no branch to match a pull request");
  if (others.some((other) => inside(entry.path, other)))
    return keep(entry, "another worktree lies inside it");
  if (inUse.some((cwd) => cwd === entry.path || inside(entry.path, cwd)))
    return keep(entry, "a running process works in it");
  return null;
}

// The rules on what the worktree holds and on its pull request.
function decideByContent(entry, read, { now, quietHours = QUIET_HOURS }) {
  const { changed, precious } = readStatus(read.status);
  if (changed) return keep(entry, "uncommitted or untracked changes");
  if (precious.length > 0)
    return keep(entry, `ignored files that nothing rebuilds: ${precious.join(", ")}`);
  const pr = pullRequestOf(read.prs);
  if (pr === null) return keep(entry, `no pull request for branch ${entry.branch}`);
  if (pr.state !== "MERGED")
    return keep(entry, `pull request #${pr.number} is ${pr.state.toLowerCase()}`);
  if (read.head !== pr.headRefOid)
    return keep(entry, `commits after the merged head of pull request #${pr.number}`);
  if (!(now - Date.parse(pr.mergedAt) >= quietHours * 3_600_000))
    return keep(
      entry,
      `pull request #${pr.number} merged less than ${quietHours} hours ago, may still be in use`,
    );
  return {
    path: entry.path,
    branch: entry.branch,
    action: "remove",
    reason: `pull request #${pr.number} merged at this commit`,
    head: read.head,
  };
}

// The rules of one entry, in order. `facts(entry)` reads the status, the HEAD and the pull requests of a worktree; it may throw.
export function decideOne(entry, context) {
  const kept = keepByPlace(entry, context);
  if (kept) return kept;
  let read;
  try {
    read = context.facts(entry);
  } catch (error) {
    return keep(entry, `cannot be read, so kept: ${error.message.split("\n")[0]}`);
  }
  return decideByContent(entry, read, context);
}
