#!/usr/bin/env node
// Entry point for all Claude Code hooks of this repo (US-QG-07, US-DEV-02).
// Usage from .claude/settings.json: node .claude/hooks/run.mjs <guard-edit|guard-bash|guard-read|after-edit|after-bash|stop|subagent-stop|subagent-push>
// A hook must never hang or break a session: every step has a time limit and unexpected errors end with exit 0.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  baselineGrows,
  isBaselineFile,
  LAYOUT_CONFIG,
  manifestEditGrowth,
  textAfter,
} from "./baseline-growth.mjs";
import { isManifestPath } from "../../app/tools/check/code/layout/layout-manifest.mjs";
import { bashGateWrite } from "./bash-writes.mjs";
import {
  APPLIED_FROM_DEV,
  changedPaths,
  loadFingerprint,
  matchingOriginDev,
  mergeBaseBlobs,
  originDevBlobs,
  readRecord,
  SHA,
  storeFingerprint,
  storeOrigin,
  takeFingerprint,
} from "./gate-fingerprint.mjs";
import { CONFIRMATIONS_FILE, needsQuestion, PLAN_FILE } from "./gate-confirmations.mjs";
import { gateEditVerdict, isSubagent } from "./gate-guard.mjs";
import { appendDecision, LOG_FILE } from "./gate-log.mjs";
import { FINGERPRINT_FILE, KEY_FILE } from "./gate-names.mjs";
import { keyOf, MAC_SUFFIX, sealRead } from "./gate-seal.mjs";
import {
  asksBeforeEdit,
  branchMigrationVerdict,
  ENV_READ_REASON,
  envReadRefusal,
  isCodePath,
  isMigrationFile,
  isSpecPath,
  judgeCommand,
  MIGRATION_REASON,
  prettierCanFormat,
  ranGates,
  recordWriteRefusal,
} from "./rules.mjs";
import {
  LOCK_BUSY_EXIT,
  LOCK_NAME,
  LOCK_WAIT_SECONDS,
  RUN_LIMIT_SECONDS,
  STAMP_NAME,
  hasGitFile,
  subagentStop,
} from "./subagent-gates.mjs";
import { BudgetSpent, budgetOver, startBudget, timeLeft } from "./hook-budget.mjs";
import { subagentPush } from "./subagent-push.mjs";

const event = process.argv[2];
// A request that cannot be read is denied by guard-read (US-QG-07, issue 2354) and says nothing to subagent-push (issue 2371);
// every other event fails here as it always did.
let input = {};
let unreadable = false;
try {
  input = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
  if (input === null || typeof input !== "object")
    throw new SyntaxError("the request is not an object");
} catch (error) {
  if (event !== "guard-read" && event !== "subagent-push") throw error;
  unreadable = true;
}
// Round 7 (issue 3429, review 3, finding 2b): every git call of the hook ignores replace refs and grafts, so that a `git replace` in the
// repository cannot change the commits that the gate files are read from (the children inherit this environment).
process.env.GIT_NO_REPLACE_OBJECTS = "1";
// Round 8 (issue 3429, review 4, major A): a grafts file or a commit-graph file in the repository could claim another history or another
// tree for a commit, so no git call of the hook reads them. The setting is added after those that the environment already carries.
process.env.GIT_GRAFT_FILE = os.devNull;
const configCount = Number(process.env.GIT_CONFIG_COUNT) || 0;
process.env.GIT_CONFIG_COUNT = String(configCount + 1);
process.env[`GIT_CONFIG_KEY_${configCount}`] = "core.commitGraph";
process.env[`GIT_CONFIG_VALUE_${configCount}`] = "false";
// Round 7 (issue 3429, review 3, finding 4): the nearest folder that exists. A deleted worktree is not "git is not installed": the
// repository above it stays the watched one.
function existingFolder(p) {
  let folder = path.resolve(p);
  while (!fs.existsSync(folder) && path.dirname(folder) !== folder) folder = path.dirname(folder);
  return folder;
}
const root = existingFolder(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
// Round 7 (issue 3429, review 3, finding 3): whether the folder or a folder above it holds a `.git` entry (a checkout or a worktree).
function hasGitEntry(folder) {
  for (let dir = path.resolve(folder); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".git"))) return true;
    if (path.dirname(dir) === dir) return false;
  }
}
// Whether git says the folder is inside a git dir (`.git/…`), where a work tree is not expected.
function insideGitDir(folder) {
  try {
    return (
      execFileSync("git", ["rev-parse", "--is-inside-git-dir"], {
        cwd: folder,
        encoding: "utf8",
        timeout: timeLeft(3000),
        stdio: ["ignore", "pipe", "pipe"],
      }).trim() === "true"
    );
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    return false;
  }
}
// Round 4 (issue 3431, finding 5): a call takes at most the time left of the budget of guard-bash and after-bash (hook-budget.mjs).
const run = (cmd, args, opts = {}) => {
  const { timeout = 20000, ...rest } = opts;
  return execFileSync(cmd, args, {
    cwd: root,
    encoding: "utf8",
    timeout: timeLeft(timeout),
    stdio: ["ignore", "pipe", "pipe"],
    ...rest,
  });
};
// Git's view of a folder: the top of its worktree, the common git dir that every worktree of one repository shares, and
// the folder with its links resolved (git reports resolved paths). Null outside a repository or when git fails (US-QG-07).
// One hook run asks about many paths of one repository, so each folder is asked once (issue 2554).
const repoCache = new Map();
function repoAt(folder) {
  if (!repoCache.has(folder)) repoCache.set(folder, repoAtFresh(folder));
  return repoCache.get(folder);
}
// Round 6 (issue 3429, finding M2): null only when git says the folder is not in a repository. Every other failure (a timeout, no
// git, a broken config or HEAD, a folder without a work tree) throws with the reason, because a null folder has no watched worktree
// and its gate files would pass unseen. The callers turn the error into a block or an ask (needsAskFor, the dispatch catch).
function repoAtFresh(requested) {
  const folder = existingFolder(requested);
  let out;
  try {
    // One git call gives the top, the common dir and this worktree's git dir (issue 3431: it was two calls, plus one more for the
    // place of the confirmation record). The branch is not asked here: `--symbolic-full-name HEAD` fails on an unborn branch (exit
    // 128), while `--absolute-git-dir` works in a repository without a commit (checked in a scratch repository, round 2).
    out = execFileSync(
      "git",
      [
        "rev-parse",
        "--path-format=absolute",
        "--show-toplevel",
        "--git-common-dir",
        "--absolute-git-dir",
      ],
      {
        cwd: folder,
        encoding: "utf8",
        timeout: timeLeft(3000),
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    // Round 7 (issue 3429, review 3, finding 3): "not a git repository" is an answer only when no folder above holds a `.git` entry.
    // A `.git` that git no longer reads (a garbage HEAD, a moved HEAD) is a broken repository, and it blocks.
    if (/not a git repository/.test(String(error.stderr ?? ""))) {
      if (!hasGitEntry(folder)) return null;
      throw new Error(gitFailure(folder, error));
    }
    // Round 6 fix (regression found by worktree.test.mjs 462 and 479): a folder inside a git dir (`.git/worktrees/x`) has no work tree,
    // so it holds no gate file of a checkout and is not a watched worktree. Round 7: only inside a git dir; a `core.bare` checkout
    // (no work tree, but not inside a git dir) throws, so its gate files are not passed unseen.
    if (/must be run in a work tree/.test(String(error.stderr ?? ""))) {
      if (insideGitDir(folder)) return null;
      throw new Error(gitFailure(folder, error));
    }
    throw new Error(gitFailure(folder, error));
  }
  // Round 6 (issue 3429, finding m4): a path may hold a newline. The three values are absolute (--path-format), so they are cut only before
  // a line that starts with "/"; any other count fails closed (a newline followed by "/" inside a path would give a fourth value).
  const values = out.split(/\n(?=\/)/);
  if (values.length !== 3 || !values[2].endsWith("\n"))
    throw new Error(
      `git gave an unreadable answer for ${folder}, so its gate files cannot be checked`,
    );
  values[2] = values[2].slice(0, -1);
  const [toplevel, common, dir] = values;
  if (!toplevel)
    throw new Error(`git gave no work tree for ${folder}, so its gate files cannot be checked`);
  try {
    return {
      toplevel: fs.realpathSync(toplevel),
      common: fs.realpathSync(path.resolve(folder, common)),
      folder: fs.realpathSync(folder),
      dir,
    };
  } catch (error) {
    throw new Error(
      `${folder} cannot be read (${error.code ?? "error"}), so its gate files cannot be checked`,
    );
  }
}

// The trusted origin/dev of the repository at `folder` (round 6, issue 3429 M3): { sha, url } or null. The gate files of a worktree are
// excused by the blobs of this commit, never by the local ref: a command can move the local ref (`git push . +FETCH_HEAD:refs/remotes/
// origin/dev`, a remote setting, a script that writes .git), and the local ref is not a source of trust. The commit is kept in the
// sealed record of the common git dir and moves on only when the real remote confirms the local ref's commit as dev (advanceOrigin).
// A record for another URL than the one origin has now gives no trust, and neither does a missing record that the remote does not confirm.
// Round 7 (issue 3429, review 3, findings 1 and 5): the record is one per common git dir, so a new worktree uses the record of the
// repository and never makes its own first-use trust. It is trusted for the URL that this worktree resolves (`--get-url` expands
// insteadOf per worktree), so a worktree with another URL gets no trust from it. One answer per common dir and URL in a run.
const originMemo = new Map();
function trustedOrigin(folder) {
  const repo = repoAt(folder);
  if (repo === null) return null;
  const url = gitAnswer(repo, ["ls-remote", "--get-url", "origin"], 3000);
  if (url === null || url === "") return null;
  const memoKey = `${repo.common}\n${url}`;
  if (!originMemo.has(memoKey)) originMemo.set(memoKey, advanceOrigin(repo, url));
  return originMemo.get(memoKey);
}

// The variables that point git at a repository from anywhere, and with it at the settings of that repository (issue 3446).
const REPO_VARIABLES = ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"];
// The git answer for one question, or null when git does not give an answer (a missing ref or remote). A budget error propagates.
// `without` names the environment variables that git does not get.
function gitAnswer(repo, args, timeout, without = []) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  for (const name of without) delete env[name];
  try {
    return run("git", args, { cwd: repo.toplevel, timeout, env }).trim();
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    return null;
  }
}

// Round 6 (issue 3431, time budget): the real remote is asked at most once per hook run for each common git dir and origin URL. The
// answer, a failed one (null) included, is shared by the worktrees of that remote in this process; nothing is written to disk. The URL
// is the one the worktree resolves, so a worktree with its own remote URL never takes the answer of another URL.
// Round 7 (review 3, findings 2a and 2c): `ls-remote` matches the end of a ref name, so refs/heads/a/refs/heads/dev is listed too; only
// the line of exactly refs/heads/dev counts. The program at the other end is named here, so remote.origin.uploadpack cannot replace it.
// Issue 3446: the question runs outside the repository and names the URL, so the settings of the repository (a proxy without certificate
// checks, core.sshCommand) do not decide who answers. The settings of the user and the machine still apply: the login needs them.
const DEV_REF = "refs/heads/dev";
const OUTSIDE = { toplevel: path.parse(root).root };
const remoteMemo = new Map();
// A path relative to the checkout (../origin.git) means another folder outside it. A colon before the first slash marks a host or scheme.
const urlFromOutside = (repo, url) =>
  /^[^/]*:/.test(url) ? url : path.resolve(repo.toplevel, url);
function remoteDevAnswer(repo, url) {
  const memoKey = `${repo.common}\n${url}`;
  if (!remoteMemo.has(memoKey)) {
    const target = urlFromOutside(repo, url);
    const args = ["ls-remote", "--upload-pack=git-upload-pack", "--", target, DEV_REF];
    const lines = (gitAnswer(OUTSIDE, args, 4000, REPO_VARIABLES) ?? "")
      .split("\n")
      .map((line) => line.split("\t"));
    const sha = lines.find(([, ref]) => ref === DEV_REF)?.[0];
    remoteMemo.set(memoKey, SHA.test(sha ?? "") ? sha : null);
  }
  return remoteMemo.get(memoKey);
}

// The commit of the local origin/dev, or null. It is never trusted by itself.
function localDev(repo) {
  const args = ["rev-parse", "--verify", "-q", "refs/remotes/origin/dev^{commit}"];
  const sha = gitAnswer(repo, args, 3000);
  return SHA.test(sha ?? "") ? sha : null;
}

// Whether commit `older` is part of the history of `newer`. False when a commit is not here or git fails.
function isPartOf(repo, older, newer) {
  return gitAnswer(repo, ["merge-base", "--is-ancestor", older, newer], 3000) !== null;
}

// What guard-bash says when a repository has no origin record (review 4, major B): the clone is fresh, the record was removed or damaged,
// or the hooks are older than it. The hook cannot tell these apart, because a command can remove every trace of its state (review 5), so
// the URL is taken only after this refusal, never silently (owner decision 2026-12-31). One text per common git dir; a user name or
// password in the URL is not shown.
// The pins wait beside the notices: guard-bash queues them in the refusal that shows the notices, after the states, so a check that fails
// or a state that cannot be stored pins nothing, and the notice comes again.
const originNotices = new Map();
const originPins = [];
function newOriginNotice(url, live) {
  const shown = url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, "$1");
  return `This repository has no valid record of the trusted origin, so this Bash command is refused once. From the next command on, the hook trusts the dev branch of ${shown} (local origin/dev: ${live ?? "none"}). This is expected once in a fresh clone. If this address is not the project's repository, or a command removed the record, stop and ask the owner (US-QG-07, issue 3429).`;
}

// The origin record of the repository, moved on when the local origin/dev did (round 7, review 3, findings 1 and 5). It sits in the
// common git dir, beside the state of the main checkout, and all worktrees share it. The local commit is taken when the real remote
// reports it for dev, or when the remote is already ahead and the local commit is provably on the way from the record to the remote's
// dev: forward only, so an older dev never replaces a newer one. Two hooks may write at once: each write replaces the whole file, and a
// lost step is taken again by the next check, because the local ref still differs from the record.
// Only guard-bash makes a record (review 4, major B and minor C), and only in the refusal that shows the URL (review 5). It pins the URL
// with no commit (sha null) until the remote confirms one. A repository without a remote named origin (git then answers the name itself)
// has nothing to trust: it gets no record and no refusal.
let devNotConfirmed = false;
function advanceOrigin(repo, url) {
  if (url === "origin") return null;
  const file = path.join(repo.common, FINGERPRINT_FILE);
  const key = keyOf(repo.common);
  const stored = readRecord(file, key).origin;
  if (stored === null) {
    if (event !== "guard-bash" || originNotices.has(repo.common)) return null;
    originNotices.set(repo.common, newOriginNotice(url, localDev(repo)));
    originPins.push(() => storeOrigin(file, key, { sha: null, url }));
    return null;
  }
  if (stored.url !== url) return null;
  const last = stored.sha;
  const trusted = last === null ? null : stored;
  const live = localDev(repo);
  if (live === null || last === live) return trusted;
  const remote = remoteDevAnswer(repo, url);
  if (remote === null) return trusted;
  const onTheWay = () =>
    (last === null || isPartOf(repo, last, live)) && isPartOf(repo, live, remote);
  if (remote !== live && !onTheWay()) {
    devNotConfirmed = true;
    return trusted;
  }
  const origin = { sha: live, url };
  storeOrigin(file, key, origin);
  return origin;
}

// Keeps the origin record in step (round 7, review 3, findings 1 and 5): the first check of a repository seals it, before a later command
// can change the URL, and the check after a command follows a fetch at once, before the remote moves on. The remote is asked only when
// there is no confirmed commit yet or, after a command, when the local origin/dev differs from it.
function followOrigin(afterCommand) {
  for (const folder of new Set([root, input.cwd ?? root])) {
    const repo = repoAt(folder);
    if (repo === null) continue;
    const file = path.join(repo.common, FINGERPRINT_FILE);
    const sha = readRecord(file, keyOf(repo.common)).origin?.sha ?? null;
    if (sha === null || (afterCommand && sha !== localDev(repo))) trustedOrigin(folder);
  }
}

// What a refusal adds when the remote's dev is not the local origin/dev (round 7, review 3, finding 5).
const fetchAgain = () =>
  devNotConfirmed
    ? " The remote does not confirm the local origin/dev as its dev. If a merge of dev brought these files in, dev has moved on since: fetch again (git fetch origin) and merge origin/dev."
    : "";

// The longest Bash command that is judged (round 6, issue 3429, finding M4): 64 KB of text, so that the judgement fits the hook budget.
const MAX_COMMAND = 64 * 1024;
function tooLongReason() {
  return `This command is longer than ${MAX_COMMAND / 1024} KB, so it is refused before it runs: such a text cannot be checked within the time of the hook (US-QG-07, issue 3429). Split it into shorter commands.`;
}

// The reason for a check that could not run (round 6, issue 3429 M2): what broke, and that gate files stay unchecked until git answers.
function brokenCheckReason(error) {
  const cause = String(error?.message ?? error).split("\n")[0];
  return `The gate check could not run: ${cause}. Gate files are not checked until git answers again, so the owner decides on any gate change. The next call is checked again (US-QG-07, issue 3429).`;
}

// The reason a git call for a folder failed, in words the keeper can act on (round 6, issue 3429 M2).
function gitFailure(folder, error) {
  // Round 7 (review 3, finding 4): ENOENT says "git is not installed" only when the folder exists; a missing folder is named as such.
  if (error.code === "ENOENT" && isFolder(folder))
    return `git is not installed, so ${folder} cannot be checked`;
  if (error.code === "ENOENT")
    return `${folder} does not exist, so its gate files cannot be checked`;
  if (error.code === "ETIMEDOUT" || error.signal) return `git did not answer for ${folder} in time`;
  const first = String(error.stderr ?? error.message ?? "")
    .split("\n")
    .find((line) => line.trim());
  return `git failed for ${folder}: ${(first ?? "no reason given").trim()}`;
}

// Whether git failed for a folder in a way that says nothing about the repository: a timeout or a broken git, not "not a git
// repository" (issue 2554, round 2). Such a folder has an unknown place, and a gate decision fails closed for it.
function gitUnanswered(folder) {
  try {
    execFileSync("git", ["rev-parse", "--git-dir"], {
      cwd: folder,
      timeout: timeLeft(3000),
      stdio: ["ignore", "ignore", "pipe"],
    });
    return false;
  } catch (error) {
    return !/not a git repository/.test(String(error.stderr ?? ""));
  }
}

function isFolder(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// The root that owns a file, and the file's path from that root (US-QG-07, FR-QG-17). A file in a worktree of this
// repository is judged by its path inside that worktree, whichever folder the session started in. Any other file keeps
// the path from `root`, which starts with ".." and so matches no pattern.
function locate(file) {
  const abs = path.resolve(root, file ?? "");
  const fromRoot = {
    root,
    file: path.relative(root, abs).split(path.sep).join("/"),
  };
  // A new file may sit in a folder that does not exist yet: git answers for the nearest folder that does. A file is no folder:
  // `cp a.ts x.ts` is also judged as x.ts/a.ts (issue 3374).
  let folder = path.dirname(abs);
  while (!isFolder(folder) && path.dirname(folder) !== folder) folder = path.dirname(folder);
  const session = repoAt(root);
  const owner = session && repoAt(folder);
  // Git did not answer for the folder of the file while the session is in a repository: the place is unknown, and a gate
  // decision for it fails closed (issue 2554, round 2).
  if (session && !owner && gitUnanswered(folder)) return { ...fromRoot, unknown: true };
  if (!owner || owner.common !== session.common) return fromRoot;
  const real = path.join(owner.folder, path.relative(folder, abs));
  return {
    root: owner.toplevel,
    file: path.relative(owner.toplevel, real).split(path.sep).join("/"),
  };
}

// The path with its links resolved: the nearest folder that exists is resolved, the rest is kept as written (US-QG-07).
function realpath(p) {
  const rest = [];
  let existing = p;
  while (!fs.existsSync(existing) && path.dirname(existing) !== existing) {
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  return path.join(fs.realpathSync(existing), ...rest);
}

// The place a write reaches (US-QG-07): a symlink is followed, a dangling one too, because a Write creates the file it points to.
// Without this a link inside .claude/hooks would hide a file outside it from the record check.
function landingPlace(p, depth = 0) {
  let stat = null;
  try {
    stat = fs.lstatSync(p);
  } catch {
    // Not there: the path is judged as it is written.
  }
  if (stat?.isSymbolicLink() && depth < 16)
    return landingPlace(path.resolve(path.dirname(p), fs.readlinkSync(p)), depth + 1);
  return realpath(p);
}

// The names of a path as they are on disk: this disk is case-insensitive, so `MAKEFILE` is the file `Makefile` (issue 2554).
// The listings of the folders are read once per hook run.
const listings = new Map();
function canonicalCase(p) {
  const parts = path.resolve(p).split(path.sep).filter(Boolean);
  let current = path.sep;
  for (let i = 0; i < parts.length; i++) {
    if (!listings.has(current)) {
      try {
        listings.set(current, fs.readdirSync(current));
      } catch {
        listings.set(current, null);
      }
    }
    const names = listings.get(current);
    if (names === null) return path.join(current, ...parts.slice(i));
    const hit = names.includes(parts[i])
      ? parts[i]
      : names.find((n) => n.toLowerCase() === parts[i].toLowerCase());
    if (hit === undefined) return path.join(current, ...parts.slice(i));
    current = path.join(current, hit);
  }
  return current;
}

// Whether a path is a gate file (issue 2554, round 2): judged as written and with the case of the names on disk and the links
// followed. A place that git cannot answer for is a gate file (fail closed).
function gateAt(abs) {
  return [abs, landingPlace(canonicalCase(abs))].some((p) => {
    const place = locate(p);
    return place.unknown === true || asksBeforeEdit(place.file);
  });
}

// The state of a migration (US-DEV-07, issue 3374): "applied" when it is on origin/dev or git cannot tell, "branch" when only the
// branch has it, null for a new one in no commit and for any other file. Judged as written and with its links followed.
function migrationAt(abs) {
  let state = null;
  for (const p of new Set([abs, landingPlace(canonicalCase(abs))])) {
    const { root: folder, file } = locate(p);
    if (!isMigrationFile(file) || missingIn(folder, "HEAD", file)) continue;
    // Round 6 (issue 3429, M3): the trusted origin/dev decides. Without one the migration counts as applied (fail closed).
    const trusted = trustedOrigin(folder);
    if (trusted === null || !missingIn(folder, trusted.sha, file)) return "applied";
    state = "branch";
  }
  return state;
}

// The migration files on disk in the given checkouts, for a glob or a folder that a command names (issue 3374).
function migrationFiles(checkouts) {
  return checkouts.flatMap((checkout) => {
    const folder = path.join(checkout, "app/packages/db/migrations");
    if (!isFolder(folder)) return [];
    return fs.readdirSync(folder).map((name) => path.join(folder, name));
  });
}

// Whether a folder holds a gate file, at any depth (issue 2554): a folder that a command removes, moves or writes into is then
// refused. Links are not followed; the folders of dependencies are skipped; a folder too big to read in full holds one.
const WALK_LIMIT = 3000;
const THROWAWAY = new Set(["node_modules", ".git", "dist", "coverage", ".cache"]);
function gatesIn(abs) {
  const dir = landingPlace(canonicalCase(abs));
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch {
    return false;
  }
  if (!stat.isDirectory()) return false;
  const place = locate(path.join(dir, "x"));
  if (place.unknown) return true;
  let seen = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const child = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!THROWAWAY.has(entry.name)) stack.push(child);
        continue;
      }
      if (++seen > WALK_LIMIT) return true;
      if (asksBeforeEdit(path.relative(place.root, child).split(path.sep).join("/"))) return true;
    }
  }
  return false;
}

// The text of a script that a command runs, for the Bash guard (issue 2554): undefined when the file is missing, null when it
// cannot be read or is too big, else the text.
const SCRIPT_LIMIT = 64 * 1024;
function readScript(abs) {
  try {
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size > SCRIPT_LIMIT) return null;
    return fs.readFileSync(abs, "utf8");
  } catch (error) {
    return error.code === "ENOENT" ? undefined : null;
  }
}

// Whether a file has a second name (a hard link) in a repository (issue 2554, round 2): a write through it reaches the other name.
function linked(abs) {
  try {
    const stat = fs.statSync(abs);
    return stat.isFile() && stat.nlink > 1 && repoAt(path.dirname(abs)) !== null;
  } catch {
    return false;
  }
}

// The gate files of the worktree at `toplevel`: the files git lists, tracked or not, that the gate rules judge (issue 2554). A git
// failure throws (round 2 of issue 3431): an empty list would drop that worktree without a trace. The lists are read at once by
// prefetchGateLists when the hook starts; a list that is not there yet is read here.
const gateLists = new Map();
const LIST_ARGS = ["ls-files", "-co", "--exclude-standard"];
// asksBeforeEdit depends on the name only, and the folders of one repository list the same names: each name is judged once
// per hook run (issue 3431: judging every name of 111 listings took about 5 s on the main thread).
const gateVerdicts = new Map();
const isGateName = (name) => {
  if (!gateVerdicts.has(name)) gateVerdicts.set(name, asksBeforeEdit(name));
  return gateVerdicts.get(name);
};
const gateNames = (text) => text.split("\n").filter((f) => f !== "" && isGateName(f));
function gatePathsRel(toplevel) {
  if (!gateLists.has(toplevel)) {
    const listed = execFileSync("git", LIST_ARGS, {
      cwd: toplevel,
      encoding: "utf8",
      timeout: timeLeft(5000),
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
    gateLists.set(toplevel, gateNames(listed));
  }
  return gateLists.get(toplevel);
}

// The gate lists of the watched worktrees, read concurrently in a pool as wide as the cores (issue 3431, round 2: one list of ~6900
// files takes about 0.1 s, and 120 of them in a row take seconds). A failed or timed-out read is not kept: gatePathsRel reads that
// worktree again and throws, so the check fails closed. The pool only fills `gateLists`; it changes no verdict.
function prefetchGateLists(folders) {
  const queue = [...new Set(folders)].filter((folder) => !gateLists.has(folder));
  const readOne = (folder) =>
    new Promise((resolve) => {
      execFile(
        "git",
        LIST_ARGS,
        { cwd: folder, encoding: "utf8", timeout: timeLeft(5000), maxBuffer: 64 * 1024 * 1024 },
        (error, stdout) => {
          // Round 4 (issue 3431, finding 6): a throw in this callback ends the hook outside every catch. A listing that cannot be
          // judged is not kept: gatePathsRel reads it again and throws, so the check fails closed.
          if (!error) {
            try {
              gateLists.set(folder, gateNames(stdout));
            } catch {
              // Not kept; the check reads this worktree again and blocks (see above).
            }
          }
          resolve();
        },
      );
    });
  const worker = async () => {
    while (queue.length > 0) await readOne(queue.shift());
  };
  const width = Math.min(Math.max(1, os.cpus().length), queue.length);
  return Promise.all(Array.from({ length: width }, worker));
}

// The state of the gate files of the session's worktree (second layer, issue 2554): the stored state (null when missing or not
// verified), the state now, and the gate paths whose content differs. Null outside a repository.
// The worktrees of the repository of `folder` that git lists (the main checkout and those under .worktrees/), and the top of
// `folder` itself (round 3, issue 2554). Git failing throws: the callers block.
function worktreesOf(folder) {
  const repo = repoAt(folder);
  if (!repo) return [];
  return [repo.toplevel, ...worktreeEntries(folder).map((entry) => entry.path)].filter((p) =>
    fs.existsSync(p),
  );
}

// The worktrees of the repository of `folder` with their branch (null when detached), from one `git worktree list` per repository and
// hook run (issue 3431). Git failing throws: the callers block.
const listCache = new Map();
function worktreeEntries(folder) {
  const repo = repoAt(folder);
  if (!repo) return [];
  if (!listCache.has(repo.common)) {
    const entries = [];
    // Round 6 (issue 3429, finding m4): `-z` ends each field with NUL, so a folder name with a newline in it is one path and is watched.
    for (const field of run("git", ["worktree", "list", "--porcelain", "-z"], {
      cwd: repo.folder,
      timeout: timeLeft(3000),
    }).split("\0")) {
      if (field.startsWith("worktree ")) {
        entries.push({ path: realpath(field.slice("worktree ".length)), branch: null });
      } else if (field.startsWith("branch ") && entries.length > 0) {
        entries[entries.length - 1].branch = field.slice("branch ".length);
      }
    }
    listCache.set(repo.common, entries);
  }
  return listCache.get(repo.common);
}

// The worktrees whose gate files the fingerprint covers: those of the Bash command's folder, and those of the session (round 3).
const foldersToWatch = () => [
  ...new Set([...worktreesOf(root), ...worktreesOf(input.cwd ?? root)]),
];

// Issue 2578: true when a worktree folder holds nothing but its git file (the `git worktree remove` under way). Any other entry, or a
// folder that cannot be read, is not that case: the worktree stays and blocks (fail closed).
function onlyGitFileLeft(folder) {
  try {
    return fs.readdirSync(folder).every((name) => name === ".git");
  } catch {
    return false;
  }
}

// The fingerprint state of each watched worktree (round 3, issue 2554): the stored state (null when missing or not verified), the
// state now, and the gate paths whose content differs, named from the session root. Any error throws: the callers block.
function fingerprintStates() {
  const own = repoAt(root)?.toplevel;
  const states = foldersToWatch().map((folder) => {
    const repo = repoAt(folder);
    const spot = confirmationSpot(folder);
    // Issue 2578: a worktree that `git worktree remove` takes away while this hook runs is still listed, but has lost its files (the
    // folder goes first, the git folder last). It has no gate file left, so it drops out silently and is not drift. The worktree of
    // the session itself never drops out: its gate files must stay (fail closed).
    if (!repo || !spot) {
      if (folder !== own && !fs.existsSync(path.join(folder, ".git"))) return null;
      throw new Error(`${folder} is not a worktree that git can read`);
    }
    const key = keyOf(repo.common);
    const file = path.join(spot.dir, FINGERPRINT_FILE);
    const prev = loadFingerprint(file, key);
    // Round 2 of issue 3431: a listing that fails throws (a timeout is no empty list). Only a worktree that is really gone drops out
    // (issue 2578); a live one with no gate file left changes the state and blocks below, it does not drop out.
    let rels;
    try {
      rels = gatePathsRel(folder);
    } catch (error) {
      if (folder !== own && !fs.existsSync(path.join(folder, ".git"))) return null;
      throw error;
    }
    const next = takeFingerprint(folder, rels);
    // Issue 2578 (round 2 of issue 3431): no gate file left drops a worktree out only when nothing but its git folder file is left
    // (the removal under way). A live worktree whose gate files are deleted while other files stay is drift and blocks below.
    if (
      folder !== own &&
      Object.keys(next).length === 0 &&
      prev &&
      Object.keys(prev).length > 0 &&
      onlyGitFileLeft(folder)
    )
      return null;
    const named = (p) => path.relative(realpath(root), path.join(folder, p)) || p;
    // Issue 2557: a gate file equal to its blob in origin/dev is reviewed work brought in by a fast-forward, a merge or a
    // fresh worktree. It does not block and is logged as applied. A file that differs, a missing origin/dev or a git error blocks.
    // A worktree without a stored state (a fresh one) is verified only when all its gate files and those of origin/dev are equal.
    const candidates = prev === null ? null : changedPaths(prev, next);
    let unverified = prev === null;
    let changedRel = candidates ?? [];
    const applied = [];
    // Round 6 (issue 3429, M3): the excuse reads the trusted commit of origin/dev, or none (null) when there is no trusted one.
    const trusted = prev === null || changedRel.length > 0 ? trustedOrigin(folder) : null;
    if (prev === null || changedRel.length > 0) {
      const fromDev = matchFromDev(folder, prev === null ? null : changedRel, trusted);
      if (prev === null) {
        if (fromDev?.all) {
          unverified = false;
          applied.push("(the stored state)");
        } else if (matchFromBase(folder, trusted)) {
          // Issue 2893: a worktree cut from an older dev (dev moved after the claim) holds the gate files of that dev commit.
          unverified = false;
          applied.push("(the stored state, from the merge base with origin/dev)");
        }
      } else if (fromDev) {
        applied.push(...changedRel.filter((rel) => fromDev.equal.has(rel)).map(named));
        changedRel = changedRel.filter((rel) => !fromDev.equal.has(rel));
      }
    }
    const changed = changedRel.map(named);
    // Round 7 (issue 3429, review 3, known case): a state that cannot be verified names the gate files that differ from the local origin/dev.
    const differs = unverified ? localDiffers(folder, named) : [];
    // Round 6 (issue 3429, M1): a check that runs out of time names these files in its replacement reason.
    for (const name of changed) changedNames.add(name);
    // The rule of issue 2578 once more: the worktree may have been removed since this check began (issue 3362).
    const suspicious = unverified || changed.length > 0;
    if (suspicious && folder !== own && !fs.existsSync(path.join(folder, ".git"))) return null;
    return { folder, file, key, prev, next, changedRel, changed, applied, unverified, differs };
  });
  return states.filter((state) => state !== null);
}

// Which gate files of `folder` equal their blob in origin/dev (issue 2557). With `rels` null, all gate files of the worktree and of
// origin/dev are compared and `all` says whether every one is equal. Null when origin/dev is missing or git fails (fail closed).
// Round 6 (issue 3429, M1 and M3): `trusted` is the trusted origin/dev (trustedOrigin), null when there is none; a spent budget is not
// an answer and propagates, so the check ends instead of storing a state.
function matchFromDev(folder, rels, trusted) {
  if (!trusted) return null;
  try {
    const blobs = originDevBlobs(folder, asksBeforeEdit, trusted.sha);
    const list = rels ?? [...new Set([...gatePathsRel(folder), ...Object.keys(blobs)])];
    const equal = matchingOriginDev(folder, list, blobs);
    return { equal, all: equal.size === list.length };
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    return null;
  }
}

// Whether every gate file of `folder` equals its blob in the merge base of HEAD and origin/dev (issue 2893): the files of the worktree
// and those of the merge base, so a gate file that was added or removed counts too. An uncommitted change makes a file differ. False
// when origin/dev or the merge base is missing or git fails (fail closed).
function matchFromBase(folder, trusted) {
  if (!trusted) return false;
  try {
    const blobs = mergeBaseBlobs(folder, asksBeforeEdit, trusted.sha);
    const list = [...new Set([...gatePathsRel(folder), ...Object.keys(blobs)])];
    return matchingOriginDev(folder, list, blobs).size === list.length;
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    return false;
  }
}

// Round 7 (issue 3429, review 3, known case): the gate files of `folder` that differ from the LOCAL origin/dev, the ref that this check
// does not trust (no remote question is asked here). They only name the files of a refusal of a state that cannot be verified, which
// is refused anyway; a git error gives no names. A spent budget propagates.
function localDiffers(folder, named) {
  try {
    const local = execFileSync(
      "git",
      ["rev-parse", "--verify", "-q", "refs/remotes/origin/dev^{commit}"],
      {
        cwd: folder,
        encoding: "utf8",
        timeout: timeLeft(3000),
        stdio: ["ignore", "pipe", "ignore"],
      },
    ).trim();
    const blobs = originDevBlobs(folder, asksBeforeEdit, local);
    const list = [...new Set([...gatePathsRel(folder), ...Object.keys(blobs)])];
    const equal = matchingOriginDev(folder, list, blobs);
    return list.filter((rel) => !equal.has(rel)).map(named);
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    return [];
  }
}

// The refusal of a state that cannot be verified, with the names that localDiffers found, marked as not confirmed by the remote.
function unverifiedBefore(states) {
  const names = [...new Set(states.flatMap((s) => s.differs ?? []))];
  if (names.length === 0) return UNVERIFIED_BEFORE;
  return `${UNVERIFIED_BEFORE} Gate files that differ from the local origin/dev, not confirmed by the remote: ${names.join(", ")}.`;
}

// Logs the gate files that origin/dev brought in (issue 2557).
function logApplied(states, source) {
  for (const file of states.flatMap((s) => s.applied))
    logGate(root, { file, decision: APPLIED_FROM_DEV, source, ...requester() });
}

// Stores the states as the baseline of the next check. A verified state with the same content is not written again (issue 3342): a
// slow hook could otherwise put an older state over the newer one that another hook stored meanwhile.
// Round 6 (issue 3429, finding M1): in a budgeted check the store waits for the end of the dispatch and runs only when the answer
// stands. A check that ran out of time keeps the old baseline, so the next call sees the same change again and names it.
const pendingStores = [];
const changedNames = new Set();
function storeStates(states) {
  const store = () => {
    for (const { file, key, prev, next } of states)
      if (prev === null || changedPaths(prev, next).length > 0) storeFingerprint(file, key, next);
  };
  if (BUDGETED.has(event)) pendingStores.push(store);
  else store();
}

const UNVERIFIED_BEFORE =
  "The stored state of the gate files cannot be verified, so this Bash command is refused. The state is stored again now; the next command is judged on it (US-QG-07, issue 2554, round 3).";
const UNVERIFIED_AFTER =
  "The stored state of the gate files cannot be verified, so the change of this Bash command is unknown. Stop and ask the owner to look; a subagent reports it to the ticket lead (US-QG-07, issue 2554).";
const refusedBeforeBash = (list) =>
  `Gate files changed outside the hook since the last check: ${list.join(", ")}. A background write, or a command that ran no after-bash check, did it. This command is refused; the owner looks, and the state is stored again (US-QG-07, issue 2554, round 3).`;
const checkBeforeFailed = (error) =>
  `The gate files could not be checked before this Bash command (${error.message.split("\n")[0]}), so the command is refused (US-QG-07, issue 2554, round 3).`;
const checkAfterFailed = (error) =>
  `The gate files could not be checked after this Bash command (${error.message.split("\n")[0]}). The next step stops: ask the owner to look (US-QG-07, issue 2554, round 3).`;

// Moves the stored state on after an Edit or Write of `edited` (issue 2554). Only that file moves on, and the files that origin/dev
// brought in (issue 3362): any other changed gate file keeps its old entry, and a state that cannot be verified is not stored, so
// the next Bash check reports both. The entries go into the state as it is stored now, since another hook may have stored a newer
// one while this hook took the fingerprint.
function refreshFingerprint(edited) {
  try {
    const target = realpath(path.resolve(root, edited ?? ""));
    for (const { folder, file, key, prev, next, changedRel, unverified } of fingerprintStates()) {
      if (unverified) continue;
      if (prev === null) {
        storeFingerprint(file, key, next);
        continue;
      }
      const unreported = changedRel.filter((rel) => realpath(path.join(folder, rel)) !== target);
      const moved = changedPaths(prev, next).filter((rel) => !unreported.includes(rel));
      const stored = moved.length > 0 ? loadFingerprint(file, key) : null;
      if (stored === null) continue;
      for (const rel of moved) {
        if (next[rel]) stored[rel] = next[rel];
        else delete stored[rel];
      }
      storeFingerprint(file, key, stored);
    }
  } catch (error) {
    process.stderr.write(
      `hook: the gate fingerprint could not be stored (${error.message.split("\n")[0]})\n`,
    );
  }
}

// The programs whose answer depends on the checkout the command runs in: git, `make ds-snapshots` and the RUN of `make heavy`, and a
// script outside the checkouts that the command writes and runs (issue 3151). `.` and `source` run a script in the shell itself.
const NEEDS_CHECKOUTS =
  /\b(?:git|reset|clean|g?make|source|(?:ba|z|da|k)?sh|node|deno|bun|python[\d.]*|perl|ruby|php)\b|(?:^|[\s;&|(])\.\s/;

// What the Bash guard needs to place a command (US-QG-07, #1519): the folder the shell is in (the hook input's cwd,
// which the shell's cd moves), and the main checkout (the worktree whose .git is a directory) and the linked worktrees
// of the repository this hook runs in, as git lists them. Empty when git cannot tell: the guard then refuses reset and
// clean, because the place is not known.
function bashWhere() {
  try {
    const repo = repoAt(root);
    if (!repo) return {};
    // Round 6 (issue 3429, finding m4): one worktree list per run, the one that worktreeEntries reads (`-z`, so a newline in a folder
    // name is kept).
    const listed = worktreeEntries(root).map((entry) => entry.path);
    const isMain = (p) =>
      fs.existsSync(path.join(p, ".git")) && fs.statSync(path.join(p, ".git")).isDirectory();
    const main = listed.find(isMain);
    if (!main) return {};
    const isFolder = (p) => {
      try {
        return fs.statSync(p).isDirectory();
      } catch {
        return false;
      }
    };
    return {
      cwd: input.cwd ?? root,
      main,
      linked: listed.filter((p) => p !== main),
      isFolder,
      realpath,
    };
  } catch {
    return {};
  }
}

// Whether a commit (`ref`) of the file's repository lacks the file (US-QG-07, US-DEV-07). An untracked or only staged file is
// missing from HEAD. `git ls-tree <ref> -- <file>` exits 0 and prints nothing for a missing path. `git cat-file -e <ref>:<file>`
// was the first choice, but it exits 128 for a missing path as well as for every git failure, so its exit status cannot tell the
// two apart. Any other failure (not a repository, no such ref, git missing, timeout) gives no answer and counts as "has the
// file": the caller denies.
function missingIn(folder, ref, file) {
  try {
    const listed = execFileSync("git", ["ls-tree", ref, "--", file], {
      cwd: folder,
      encoding: "utf8",
      timeout: timeLeft(3000),
      stdio: ["ignore", "pipe", "ignore"],
    });
    return listed === "";
  } catch {
    // Fail closed: git did not say the file is missing.
    return false;
  }
}

// Where a worktree keeps its gate file records and which branch it is on: the git directory of the worktree (private to it,
// not tracked, not shared with the other worktrees) and the full ref of HEAD, null when HEAD is detached. Null when git
// cannot tell (US-QG-07).
function confirmationSpot(folder) {
  const repo = repoAt(folder);
  if (!repo) return null;
  const gitOut = (args) =>
    execFileSync("git", args, {
      cwd: folder,
      encoding: "utf8",
      timeout: timeLeft(3000),
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  // The branch comes from the worktree list of the run (issue 3431). A worktree the list does not name is asked as before.
  let listed = null;
  try {
    listed = worktreeEntries(folder).find((entry) => entry.path === repo.toplevel) ?? null;
  } catch {
    listed = null;
  }
  try {
    const dir = repo.dir;
    let branch = listed ? listed.branch : null;
    if (!listed) {
      try {
        branch = gitOut(["symbolic-ref", "-q", "HEAD"]) || null;
      } catch {
        // A detached HEAD: symbolic-ref exits 1, and there is no branch to key the record by.
      }
    }
    return { dir, file: path.join(dir, CONFIRMATIONS_FILE), branch };
  } catch {
    return null;
  }
}

// The text of a plain file of the git directory, or null when it is missing or cannot be read (US-QG-07).
// Named apart from readRecord, the sealed-record reader imported from gate-fingerprint.mjs (round 6 fix: duplicate declaration).
function readTextFile(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

// Whether an edit of this gate file asks the human: the branch of its worktree has not allowed the file (US-QG-07, issue 2554).
// Without a known place the file asks (fail closed).
function needsAskFor(folder, file) {
  // Round 6 (issue 3429, M2): a folder whose git cannot answer asks, it never passes as an unknown place.
  let spot;
  let repo;
  try {
    spot = confirmationSpot(folder);
    repo = repoAt(folder);
  } catch (error) {
    if (error instanceof BudgetSpent) throw error;
    return true;
  }
  if (!spot || !repo) return true;
  // The allow counts only when its MAC verifies under the repository key (issue 2554, round 2): a forged record asks.
  return needsQuestion(file, spot.branch, sealRead(spot.file, keyOf(repo.common)));
}

// Who the hook answers, for the decision log: the subagent or the main session, the permission mode and the agent type (issue 2554).
const requester = () => ({
  actor: isSubagent(input) === true ? "subagent" : isSubagent(input) === false ? "main" : "unknown",
  mode: input.permission_mode ?? null,
  agent: input.agent_type ?? null,
});

// The verdict of a Bash command for the gate files (issue 2554). A check that cannot finish asks the owner and never passes.
function bashGateVerdict(command, where = {}) {
  const subagent = isSubagent(input);
  try {
    const repo = repoAt(root);
    const gatePaths = repo
      ? gatePathsRel(repo.toplevel).map((f) => path.join(repo.toplevel, f))
      : [];
    // The folder is resolved like the gate paths of git, so a glob matches them (the temporary folders are links on macOS).
    return bashGateWrite(command, realpath(input.cwd ?? root), gateAt, {
      subagent,
      gatesIn,
      linked,
      migration: migrationAt,
      migrationFiles: () =>
        migrationFiles([
          ...new Set(
            [repo?.toplevel, where.main, ...(where.linked ?? [])].filter(Boolean).map(realpath),
          ),
        ]),
      gatePaths,
      readScript,
      linkedWorktrees: where.linked ?? [],
      // The checkouts of the repository (main and linked worktrees): a script outside them may be passed unread (issue 3151).
      checkouts: where.main ? [where.main, ...(where.linked ?? [])] : null,
      // The links of a path are followed, so a name that points into a checkout through a link is not resolved (issue 3429).
      realPath: realpath,
      // The main checkout itself: `make ds-snapshots` asks there and passes in a linked worktree (owner decision 2026-12-25).
      mainCheckout: where.main ?? null,
      // The rules of judgeCommand for the text of a script that the command writes and runs, in the folder it runs in (null: unknown;
      // issue 3151).
      judgeWritten: (text, cwd) => judgeCommand(text, { ...where, cwd }),
      // The branch is read only for a command that names a merge (issue 3095).
      mainOnDev:
        where.main &&
        /\bmerge\b/.test(command) &&
        confirmationSpot(where.main)?.branch === "refs/heads/dev"
          ? where.main
          : null,
    });
  } catch (error) {
    return {
      // Out of the time budget (issue 3431) the check denies, also in the main session: the command is not judged at all.
      decision: subagent || error instanceof BudgetSpent ? "deny" : "ask",
      file: null,
      reason:
        "This command could not be checked for writes to gate files (US-QG-07, issue 2554). Use the Edit tool for a gate file.",
    };
  }
}

// The reason of a Bash command that changed gate files (second layer, issue 2554): a subagent reverts and reports, the main
// session stops and the owner looks. A deny cannot undo a write, so the reason says what to do.
function gateChangeReason(files) {
  const list = files.join(", ");
  return isSubagent(input)
    ? `Gate files changed during this Bash command: ${list}. Subagents do not edit gate files: revert the change now and report it to the ticket lead, who asks the owner. A deny cannot undo a write (US-QG-07, issue 2554).`
    : `Gate files changed during this Bash command: ${list}. A shell wrote them outside the Edit tool, so no question reached the owner. Stop, and ask the owner to look before the next step (US-QG-07, issue 2554).`;
}

// The records of the gate files (US-QG-07, issue 2554). An edit of one of them asks the human: only the hook, make gate-plan
// and make gate-allow write them, and the plan allows nothing.
const RECORD_REASONS = {
  [CONFIRMATIONS_FILE]: `${CONFIRMATIONS_FILE} records which gate files the owner allowed. Only make gate-allow writes it (US-QG-07, issue 2554).`,
  [PLAN_FILE]: `${PLAN_FILE} lists the gate files a branch plans to change. Only make gate-plan writes it, and it allows nothing (US-QG-07).`,
  [LOG_FILE]: `${LOG_FILE} is the gate decision log. Only the hook writes it, and every line carries a MAC (US-QG-07, issue 2554).`,
  [KEY_FILE]: `${KEY_FILE} is the key of the hook records. Only the hook and the make targets read it (US-QG-07, issue 2554).`,
  [FINGERPRINT_FILE]: `${FINGERPRINT_FILE} is the stored state of the gate files. Only the hook writes it (US-QG-07, issue 2554).`,
};

// Appends one decision on a gate file to the log of the repository of `folder` (issue 2554). Without a repository there is no
// log, and nothing is written.
function logGate(folder, entry) {
  const repo = repoAt(folder);
  if (!repo) return;
  const branch = confirmationSpot(folder)?.branch ?? null;
  appendDecision(repo.common, { branch: branch && branch.replace(/^refs\/heads\//, ""), ...entry });
}

// The answers of this hook call. They are written at the end (see the dispatch below), so that a budgeted check can replace them.
const answers = [];
const print = (obj) => answers.push(obj);
const preToolUse = (permissionDecision, permissionDecisionReason) =>
  print({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision,
      permissionDecisionReason,
    },
  });

// Fingerprint of all code changes relative to origin/dev (committed, staged, unstaged, untracked) in the worktree at `dir`:
// the session's root by default, the worktree of an implementer for the SubagentStop gate (US-QG-07).
function codeFingerprint(dir = root) {
  const git = (args) => run("git", args, { cwd: dir });
  // Round 4 (issue 3429, finding 1): the full name, which no local tag or branch can shadow.
  const base = git(["merge-base", "HEAD", "refs/remotes/origin/dev"]).trim();
  const changed = git(["diff", "--name-only", base]).split("\n");
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split("\n");
  const files = [...new Set([...changed, ...untracked])].filter((f) => f && isCodePath(f)).sort();
  if (files.length === 0) return null;
  const hash = createHash("sha256");
  for (const f of files)
    hash
      .update(f)
      .update(fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f)) : "deleted");
  return hash.digest("hex");
}

// `make gates` in a worktree (US-QG-07), one run at a time across the worktrees of this repository: flock on the lock in
// the common git directory. The lock path and the wait reach the shell as arguments, never as text of the script.
function runGates(worktree) {
  const started = Date.now();
  const common = path.resolve(
    worktree,
    run("git", ["rev-parse", "--git-common-dir"], {
      cwd: worktree,
      timeout: timeLeft(3000),
    }).trim(),
  );
  const result = spawnSync(
    "bash",
    [
      "-c",
      'flock -E "$3" -w "$2" "$1" make gates 2>&1',
      "gates",
      path.join(common, LOCK_NAME),
      String(LOCK_WAIT_SECONDS),
      String(LOCK_BUSY_EXIT),
    ],
    {
      cwd: worktree,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      timeout: (LOCK_WAIT_SECONDS + RUN_LIMIT_SECONDS) * 1000,
    },
  );
  return {
    exit: result.status ?? 1,
    output: `${result.stdout ?? ""}${result.error?.message ?? ""}`,
    durationMs: Date.now() - started,
  };
}
const stateFile = () =>
  path.join(run("git", ["rev-parse", "--absolute-git-dir"]).trim(), "claude-gates-fingerprint");

// Why an edit of a baseline grows it, or null when it only shrinks it (US-QG-07). The file on disk and the tool input
// give the resulting text; an edit that cannot be placed exactly counts as growth.
function baselineEditGrowth(fileRoot, file, toolInput) {
  const abs = path.join(fileRoot, file);
  const before = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
  if (before === null) return "a new baseline file";
  const after = textAfter(toolInput, before);
  if (after === null) return "the edit cannot be placed exactly on the file";
  const { grows, reasons } = baselineGrows(file, before, after);
  return grows ? reasons.join("; ") : null;
}

// The new text of a Write, Edit, MultiEdit or NotebookEdit call: what the tool writes, not what it replaces (US-QG-07).
function newTexts(toolInput) {
  const edits = Array.isArray(toolInput.edits)
    ? toolInput.edits.map((edit) => edit?.new_string)
    : [];
  return [toolInput.content, toolInput.new_string, toolInput.new_source, ...edits].filter(
    (text) => typeof text === "string",
  );
}

// The text of a file of the working tree, null when it does not exist (US-QG-09).
function textOf(folder, file) {
  const abs = path.join(folder, file);
  return fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
}

// What the merge base with origin/dev holds of the layout config and of one README (US-QG-09): the texts that a limit
// carried over from a per-path rule is judged on. A text git cannot give is null, so a new manifest asks (fail closed).
function manifestBaseOf(folder, file) {
  const shown = (rev, name) => {
    try {
      return run("git", ["show", `${rev}:${name}`], { cwd: folder, timeout: 3000 });
    } catch {
      return null;
    }
  };
  try {
    const base = run("git", ["merge-base", "HEAD", "refs/remotes/origin/dev"], {
      cwd: folder,
      timeout: timeLeft(3000),
    }).trim();
    return { config: shown(base, LAYOUT_CONFIG), readme: shown(base, file) };
  } catch {
    return { config: null, readme: null };
  }
}

const handlers = {
  "guard-edit"() {
    const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    const abs = path.resolve(root, target ?? "");
    const place = locate(target);
    const { root: fileRoot, file } = place;
    // A text that names a hook record is refused wherever the write lands outside .claude/hooks (US-QG-07).
    const reached = locate(landingPlace(path.resolve(root, target ?? ""))).file;
    const refusal = recordWriteRefusal(reached, newTexts(input.tool_input ?? {}));
    if (refusal) return preToolUse("deny", refusal);
    // An applied migration is immutable. A new one, not yet in HEAD, is filled in after `make migration` (US-DEV-07).
    const migration = migrationAt(abs);
    if (migration === "applied") return preToolUse("deny", MIGRATION_REASON);
    // A file with a second name is refused (issue 2554, round 2): a write through the hard link reaches the other name too.
    if (!place.unknown && linked(abs))
      return preToolUse(
        "deny",
        `${file} has a second name (a hard link). A write through it reaches another file, which may be a gate file, so the edit is refused (US-QG-07, issue 2554).`,
      );
    // A migration that only the branch has may still be corrected, with the owner's answer (issue 3374).
    if (migration === "branch") {
      const verdict = branchMigrationVerdict({ subagent: isSubagent(input), file });
      return preToolUse(verdict.decision, verdict.reason);
    }
    const name = path.basename(target ?? "");
    const record = name.endsWith(MAC_SUFFIX) ? name.slice(0, -MAC_SUFFIX.length) : name;
    if (Object.hasOwn(RECORD_REASONS, record)) {
      // The records are denied for every actor and in every mode: an edit of one could allow gate files nobody was asked about,
      // or forge the log (US-QG-07, issue 2554, round 2).
      preToolUse("deny", RECORD_REASONS[record]);
      logGate(fileRoot, { file: record, decision: "deny", source: "guard-edit", ...requester() });
    } else if (place.unknown || gateAt(abs) || asksBeforeEdit(file)) {
      if (place.unknown)
        return preToolUse(
          "ask",
          `The place of ${file} is not known: git did not answer for its folder, so the edit is asked (US-QG-07, issue 2554).`,
        );
      // A gate test is not asked about (US-QG-07): it is a gate file for make merge only, and make merge reviews it there.
      // Every other gate file asks at every edit, a subagent is denied, and an automatic mode denies (issue 2554).
      const verdict = gateEditVerdict({
        subagent: isSubagent(input),
        mode: input.permission_mode,
        needsAsk: needsAskFor(fileRoot, file),
        file,
      });
      if (verdict) {
        preToolUse(verdict.decision, verdict.reason);
        logGate(fileRoot, {
          file,
          decision: verdict.decision,
          source: "guard-edit",
          ...requester(),
        });
      }
    } else if (isBaselineFile(file)) {
      let reason;
      try {
        reason = baselineEditGrowth(fileRoot, file, input.tool_input ?? {});
      } catch (e) {
        // Fail closed: a baseline that cannot be judged goes to a human.
        reason = `it could not be judged (${e.message.split("\n")[0]})`;
      }
      if (reason)
        preToolUse(
          "ask",
          `${file} is a baseline and this change grows it: ${reason}. A baseline may only shrink; growth needs a human (US-QG-07, FR-QG-17).`,
        );
    } else if (isManifestPath(file)) {
      // A layout manifest that adds or raises its expect is growth too (US-QG-09). The limit the merge base gave the
      // folder carries over (FR-QG-21), so the merge base is read as well.
      let reason;
      try {
        reason = manifestEditGrowth(
          file,
          textOf(fileRoot, file),
          input.tool_input ?? {},
          manifestBaseOf(fileRoot, file),
        );
      } catch (e) {
        // Fail closed: a manifest that cannot be judged goes to a human.
        reason = `it could not be judged (${e.message.split("\n")[0]})`;
      }
      if (reason)
        preToolUse(
          "ask",
          `${file} is a layout manifest and this change grows it: ${reason}. A folder holds more units only with a human's approval (US-QG-09, FR-QG-21).`,
        );
    }
  },
  "guard-bash"() {
    const command = input.tool_input?.command ?? "";
    // Round 6 (issue 3429, finding M4): a command over MAX_COMMAND bytes is refused before anything is judged. The judgement of a long
    // text can take longer than the hook may run (20 s); the text written by a command is part of it, so the cap covers that too.
    // Round 7 (review 3, minor 6): the cap counts bytes, not characters: a text of 2-byte characters has half as many characters.
    if (Buffer.byteLength(command, "utf8") > MAX_COMMAND)
      return preToolUse("deny", tooLongReason());
    // The state of the gate files before the command (issue 2554, second layer; round 3). A change since the last check
    // refuses this command, and so does a state that cannot be checked. The state moves on after the refusal is printed.
    let states;
    try {
      followOrigin(false);
      states = fingerprintStates();
    } catch (error) {
      logGate(root, {
        file: "(fingerprint error)",
        decision: "deny",
        source: "guard-bash",
        ...requester(),
      });
      return preToolUse("deny", checkBeforeFailed(error));
    }
    logApplied(states, "guard-bash");
    const unverified = states.some((s) => s.unverified);
    const drift = states.flatMap((s) => s.changed);
    const notices = [...originNotices.values()];
    if (unverified || drift.length > 0 || notices.length > 0) {
      for (const file of notices.length > 0 ? [...drift, "(the origin record)"] : drift)
        logGate(root, { file, decision: "blocked", source: "guard-bash", ...requester() });
      if (unverified)
        logGate(root, {
          file: "(the stored state)",
          decision: "blocked",
          source: "guard-bash",
          ...requester(),
        });
      const refusals = [...notices];
      if (unverified) refusals.push(unverifiedBefore(states));
      if (drift.length > 0) refusals.push(refusedBeforeBash(drift));
      preToolUse("deny", refusals.join(" ") + fetchAgain());
      try {
        storeStates(states);
        pendingStores.push(...originPins);
      } catch (error) {
        process.stderr.write(
          `hook: the gate state could not be stored (${error.message.split("\n")[0]})\n`,
        );
      }
      return;
    }
    try {
      storeStates(states);
    } catch (error) {
      return preToolUse("deny", checkBeforeFailed(error));
    }
    // Git facts are read only for a command that names a program whose answer depends on the checkout: git, reset or clean (US-QG-07),
    // make, a shell or an interpreter (issue 3151); the rest of the commands cost nothing.
    // Round 6 (issue 3429, finding m1): a variable also reads the checkouts, because `S=<dir> && echo e > "$S/a"` resolves the name only
    // with them (without them the target asks).
    const where =
      NEEDS_CHECKOUTS.test(command) || /\$\{?[A-Za-z_]/.test(command) ? bashWhere() : {};
    let verdict;
    try {
      verdict = judgeCommand(command, where);
    } catch {
      // A check that cannot finish refuses the command: a hook without an answer would let it pass (issue 3151, review 1).
      verdict = {
        decision: "deny",
        reason:
          "This command could not be checked against the rules (US-QG-07, issue 3151). Split it into plain commands.",
      };
    }
    // A Bash write to a gate file is judged too (issue 2554). Its deny wins over an ask of judgeCommand; a deny of judgeCommand
    // stands. Every decision of the gate check is logged, also one that an ask of judgeCommand outranks.
    const gate = verdict?.decision === "deny" ? null : bashGateVerdict(command, where);
    if (gate)
      logGate(input.cwd ?? root, {
        file: gate.file ?? "(not known)",
        decision: gate.decision,
        source: "guard-bash",
        ...requester(),
      });
    // The stricter answer wins (US-QG-07, issue 3151): a gate ask beats an allow of judgeCommand, an equal ask keeps the reason of judgeCommand.
    const STRICTNESS = { allow: 0, ask: 1, deny: 2 };
    if (gate && (!verdict || STRICTNESS[gate.decision] > STRICTNESS[verdict.decision]))
      preToolUse(gate.decision, gate.reason);
    else if (verdict) preToolUse(verdict.decision, verdict.reason);
  },
  // Read and Grep never open a secret env file (US-QG-07, issue 2354): the path and the glob are judged, not the contents. A request
  // that cannot be judged is refused, never passed: an unreadable request, or a check that throws.
  "guard-read"() {
    let refusal;
    try {
      refusal = unreadable
        ? ENV_READ_REASON
        : envReadRefusal(input.tool_name, input.tool_input ?? {});
    } catch {
      refusal = ENV_READ_REASON;
    }
    if (refusal) preToolUse("deny", refusal);
  },
  "after-edit"() {
    const { root: fileRoot, file } = locate(input.tool_input?.file_path);
    // A gate file edit that went through is logged as applied: the owner's yes to its question is the only sign of it (issue 2554).
    // Nothing is recorded: an answer covers this one edit, and only make gate-allow allows a file for the branch (US-QG-07).
    const edited = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    if (asksBeforeEdit(file)) {
      logGate(fileRoot, { file, decision: "applied", source: "after-edit", ...requester() });
      // Stored before Prettier too, which takes seconds: the check of another agent's command must not report this edit (issue 3362).
      refreshFingerprint(edited);
    }
    if (prettierCanFormat(file))
      run("pnpm", ["exec", "prettier", "--write", "--log-level", "warn", file.slice(4)], {
        cwd: path.join(fileRoot, "app"),
      });
    if (isSpecPath(file)) {
      try {
        run("node", ["app/tools/check/docs/specs/check-specs.mjs"], {
          cwd: fileRoot,
        });
      } catch (e) {
        print({
          hookSpecificOutput: {
            hookEventName: "PostToolUse",
            additionalContext: `Spec check failed after editing ${file}:\n${e.stderr || e.stdout}`,
          },
        });
      }
    }
    // The edit is the owner's answer to its question: the stored state of that file moves on with it (issue 2554, second layer).
    refreshFingerprint(edited);
  },
  "after-bash"() {
    // The second layer (issue 2554; round 3): every watched worktree is compared with the state stored before the command. A change,
    // an unverified state, or any error blocks the next step and is logged; none of them is silent. The state moves on after the block.
    let states;
    try {
      if (ranGates(input.tool_input?.command ?? ""))
        fs.writeFileSync(stateFile(), codeFingerprint() ?? "");
      followOrigin(true);
      states = fingerprintStates();
    } catch (error) {
      logGate(root, {
        file: "(fingerprint error)",
        decision: "blocked",
        source: "after-bash",
        ...requester(),
      });
      return print({ decision: "block", reason: checkAfterFailed(error) });
    }
    logApplied(states, "after-bash");
    const unverified = states.some((s) => s.unverified);
    const changed = states.flatMap((s) => s.changed);
    if (unverified || changed.length > 0) {
      for (const file of changed)
        logGate(root, { file, decision: "blocked", source: "after-bash", ...requester() });
      if (unverified)
        logGate(root, {
          file: "(the stored state)",
          decision: "blocked",
          source: "after-bash",
          ...requester(),
        });
      print({
        decision: "block",
        // Round 8: a state that cannot be verified in one worktree does not hide the files that changed in another.
        reason:
          [
            ...(unverified ? [UNVERIFIED_AFTER] : []),
            ...(changed.length > 0 ? [gateChangeReason(changed)] : []),
          ].join(" ") + fetchAgain(),
      });
    }
    try {
      storeStates(states);
    } catch (error) {
      logGate(root, {
        file: "(fingerprint error)",
        decision: "blocked",
        source: "after-bash",
        ...requester(),
      });
      print({ decision: "block", reason: checkAfterFailed(error) });
    }
  },
  stop() {
    const current = codeFingerprint();
    if (!current) return;
    const last = fs.existsSync(stateFile()) ? fs.readFileSync(stateFile(), "utf8") : "";
    if (current !== last) {
      print({
        systemMessage:
          "Heads-up: code changed since `make ci` or `make gates` last ran in this worktree. Run it before calling the work done (US-QG-07).",
      });
    }
  },
  // The SubagentStop gate of an implementer (US-QG-07): the worktree comes from the transcript, the git and process calls are here.
  "subagent-stop"() {
    const repo = repoAt(root);
    const out = subagentStop(input, {
      worktreesDir: repo && path.join(path.dirname(repo.common), ".worktrees"),
      isWorktree: hasGitFile,
      readFile: readTextFile,
      writeFile: (file, text) => fs.writeFileSync(file, text),
      stampFile: (worktree) =>
        path.resolve(
          worktree,
          run("git", ["rev-parse", "--git-path", STAMP_NAME], {
            cwd: worktree,
            timeout: timeLeft(3000),
          }).trim(),
        ),
      head: (worktree) =>
        run("git", ["rev-parse", "HEAD"], {
          cwd: worktree,
          timeout: timeLeft(3000),
        }).trim(),
      fingerprint: (worktree) => codeFingerprint(worktree),
      runGates,
      now: () => new Date().toISOString(),
    });
    if (out) print(out);
  },
  // The push check of an implementer or a ticket lead (US-QG-07, issue 2371): read-only git calls, never a block. A check that
  // cannot run says nothing, so a hook error never reaches the stop.
  "subagent-push"() {
    try {
      const repo = repoAt(root);
      const out = subagentPush(input, {
        worktreesDir: repo && path.join(path.dirname(repo.common), ".worktrees"),
        isWorktree: hasGitFile,
        readFile: readTextFile,
        branchOf: (worktree) => {
          const ref = run("git", ["symbolic-ref", "-q", "HEAD"], {
            cwd: worktree,
            timeout: timeLeft(3000),
          }).trim();
          return ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : null;
        },
        remoteHead: (worktree, branch) =>
          run("git", ["rev-parse", "--verify", "-q", `refs/remotes/origin/${branch}`], {
            cwd: worktree,
            timeout: timeLeft(3000),
          }).trim(),
        reflogText: (worktree, branch) =>
          run(
            "git",
            ["log", "-g", "--date=unix", "--format=%H %gD", `refs/remotes/origin/${branch}`, "--"],
            { cwd: worktree, timeout: 3000 },
          ),
      });
      if (out) print(out);
    } catch {
      // Silent by design: an error in this check must never break a stop (US-QG-07).
    }
  },
};

// The events that read the gate state of every watched worktree read its gate lists first, at once (issue 3431, round 2). A failure of
// this step is no verdict: the check reads the same lists itself and fails closed (gatePathsRel).
const READS_GATE_STATE = new Set(["guard-bash", "after-bash", "after-edit"]);
// Round 4 (issue 3431, finding 5): the two checks of a Bash command run on a budget of 15 s, under the 20 s that Claude Code gives
// a hook. Out of time, guard-bash denies and after-bash blocks; a cancelled hook would not block the command.
const BUDGETED = new Set(["guard-bash", "after-bash"]);
try {
  if (BUDGETED.has(event)) startBudget();
  if (READS_GATE_STATE.has(event)) {
    try {
      await prefetchGateLists(foldersToWatch());
    } catch {
      // Left to the check, which throws and blocks.
    }
  }
  handlers[event]?.();
} catch (e) {
  // A budget error that no caller swallowed ends the check here; the answer is replaced below. Any other error is a hook bug: never
  // block the session because of it, report it on stderr (shown as a non-blocking hook error).
  if (!(e instanceof BudgetSpent)) {
    process.stderr.write(`hook ${event}: ${e.message.split("\n")[0]}\n`);
    // Round 6 (issue 3429, finding M2): a check that cannot run never lets a write or a command pass silently. A write asks the
    // owner (a subagent is refused), a command is refused before it runs, and a finished command is blocked with the reason.
    if (event === "guard-edit") {
      answers.length = 0;
      preToolUse(isSubagent(input) === true ? "deny" : "ask", brokenCheckReason(e));
    } else if (event === "guard-bash") {
      answers.length = 0;
      preToolUse("deny", brokenCheckReason(e));
    } else if (event === "after-bash") {
      answers.length = 0;
      print({ decision: "block", reason: brokenCheckReason(e) });
    }
  }
}
// Issue 3431, round 4 (finding 5): a budgeted check that ended after its budget is refused, whatever it decided. Claude Code cancels a
// hook that runs past its timeout, and a cancelled PreToolUse hook does not block the call, so the answer must not be the check's.
// Round 6 (issue 3429, M1): the reason still names the gate files that this check found changed, so the keeper knows what to look at.
const named =
  changedNames.size > 0 ? ` The gate files that changed: ${[...changedNames].join(", ")}.` : "";
if (BUDGETED.has(event) && budgetOver()) {
  answers.length = 0;
  if (event === "guard-bash") preToolUse("deny", checkBeforeFailed(new BudgetSpent()) + named);
  else print({ decision: "block", reason: checkAfterFailed(new BudgetSpent()) + named });
} else {
  // Round 7 (issue 3429, review 3, minor 7): a store that fails is not silent. The answer that was computed is replaced by a refusal
  // (a deny before a command, a block after it), and the answer is printed in every case: a throw here used to lose it.
  try {
    for (const store of pendingStores) store();
  } catch (error) {
    answers.length = 0;
    const reason = `The gate state of this folder could not be stored (${String(error.message).split("\n")[0]}), so the check is not trusted: fix the state folder, then repeat the command.${named}${[...originNotices.values()].map((notice) => ` ${notice}`).join("")}`;
    if (event === "guard-bash") preToolUse("deny", reason);
    else print({ decision: "block", reason });
  }
}
for (const answer of answers) process.stdout.write(JSON.stringify(answer));
