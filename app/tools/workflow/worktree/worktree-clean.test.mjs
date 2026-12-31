// Tests of `make worktree-clean` (US-DEV-08, issue 3431): which linked worktrees go. The rules are tested on values with a fake
// git and a fake gh, so no worktree is removed and no pull request is read. The command runs in a real repository in a temporary
// folder in one test, with a fake gh on the PATH, to check the list and the removal end to end.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { clean } from "./worktree-clean.mjs";
import {
  decideOne,
  parseWorktreeList,
  pullRequestOf,
  readStatus,
} from "./worktree-clean.rules.mjs";

const cli = fileURLToPath(new URL("./worktree-clean.mjs", import.meta.url));
const MAIN = "/repo";
const WT = "/repo/.worktrees/feat-x";
const HEAD = "a1b2c3d";
const NOW = Date.parse("2026-12-31T12:00:00Z");
const merged = (overrides = {}) => ({
  number: 42,
  state: "MERGED",
  headRefOid: HEAD,
  mergedAt: "2026-12-30T12:00:00Z",
  ...overrides,
});
const readOk = (overrides = {}) => ({ status: "", head: HEAD, prs: [merged()], ...overrides });
const entry = (overrides = {}) => ({
  path: WT,
  branch: "feat-x",
  detached: false,
  locked: false,
  prunable: false,
  ...overrides,
});
const ctx = (overrides = {}) => ({
  main: MAIN,
  current: MAIN,
  exists: () => true,
  facts: () => readOk(),
  others: [MAIN, WT],
  inUse: [MAIN],
  now: NOW,
  ...overrides,
});

test("US-DEV-08 a linked worktree whose pull request is merged at its head, with nothing left, is removed", () => {
  const out = decideOne(entry(), ctx());
  assert.equal(out.action, "remove");
  assert.equal(out.head, HEAD);
  assert.match(out.reason, /pull request #42 merged at this commit/);
});

test("US-DEV-08 the main checkout and the worktree the command runs in are never removed", () => {
  assert.equal(decideOne(entry({ path: MAIN, branch: "dev" }), ctx()).action, "keep");
  assert.match(decideOne(entry(), ctx({ current: WT })).reason, /runs in is never removed/);
});

test("US-DEV-08 a worktree outside .worktrees/ is not this tool's and is kept", () => {
  const out = decideOne(entry({ path: "/elsewhere/feat-x" }), ctx());
  assert.equal(out.action, "keep");
  assert.match(out.reason, /not under .worktrees/);
});

test("US-DEV-08 a locked, prunable or missing worktree is kept, and git's own prune handles the last two", () => {
  assert.match(decideOne(entry({ locked: true }), ctx()).reason, /locked/);
  assert.match(decideOne(entry({ prunable: true }), ctx()).reason, /folder missing/);
  assert.match(decideOne(entry(), ctx({ exists: () => false })).reason, /folder missing/);
});

test("US-DEV-08 a detached worktree has no branch to match and is kept", () => {
  assert.match(decideOne(entry({ detached: true, branch: null }), ctx()).reason, /detached HEAD/);
});

test("US-DEV-08 uncommitted or untracked work keeps the worktree, even when its pull request is merged", () => {
  const out = decideOne(entry(), ctx({ facts: () => readOk({ status: " M app/x.ts\0" }) }));
  assert.equal(out.action, "keep");
  assert.match(out.reason, /uncommitted or untracked changes/);
});

test("US-DEV-08 an ignored file that nothing rebuilds keeps the worktree and is named; rebuildable ones do not", () => {
  const rebuildable = [
    "app/node_modules/",
    "app/packages/web/.turbo/",
    "app/.cache/",
    "app/.fallow/cache.bin",
    "app/packages/e2e/one-screen-report/",
    ".env.worktree",
  ].map((file) => `!! ${file}\0`);
  assert.deepEqual(readStatus(rebuildable.join("")), { changed: false, precious: [] });
  const out = decideOne(
    entry(),
    ctx({ facts: () => readOk({ status: `${rebuildable.join("")}!! .env.local\0!! a.dump\0` }) }),
  );
  assert.equal(out.action, "keep");
  assert.equal(out.reason, "ignored files that nothing rebuilds: .env.local, a.dump");
});

test("US-DEV-08 a worktree that may still be in use, or that holds another one, is kept", () => {
  const recent = [merged({ mergedAt: "2026-12-31T10:30:00Z" })];
  assert.match(
    decideOne(entry(), ctx({ facts: () => readOk({ prs: recent }) })).reason,
    /merged less than 2 hours ago/,
  );
  const undated = [merged({ mergedAt: null })];
  assert.equal(decideOne(entry(), ctx({ facts: () => readOk({ prs: undated }) })).action, "keep");
  assert.match(decideOne(entry(), ctx({ inUse: [`${WT}/app`] })).reason, /running process/);
  assert.match(
    decideOne(entry(), ctx({ others: [WT, `${WT}/.worktrees/b`] })).reason,
    /another worktree lies inside/,
  );
  assert.equal(
    decideOne(entry(), ctx({ others: [WT, `${WT}-2`], inUse: [`${WT}-2`] })).action,
    "remove",
    "a sibling with the same start of the name does not count",
  );
});

test("US-DEV-08 a commit that arrives while an earlier worktree is handled keeps the later worktree", () => {
  const second = `${MAIN}/.worktrees/feat-y`;
  const { git } = fakeGit(
    `${PORCELAIN}\nworktree ${second}\nHEAD ${HEAD}\nbranch refs/heads/feat-y\n`,
  );
  let firstGone = false;
  const removed = [];
  clean({
    apply: true,
    git: (args, cwd) => {
      if (args[1] === "remove") {
        firstGone = true;
        removed.push(args[2]);
      }
      if (args[1] === "HEAD" && cwd === second && firstGone) return "ffff999\n";
      return git(args, cwd);
    },
    gh: ghMerged,
    exists: () => true,
    canonical: (p) => p,
    cwds: () => [],
    now: () => NOW,
    log: () => {},
    err: () => {},
  });
  assert.deepEqual(removed, [WT]);
});

test("US-DEV-08 a branch with no pull request, or an open or closed one, keeps the worktree and names why", () => {
  assert.match(
    decideOne(entry(), ctx({ facts: () => readOk({ prs: [] }) })).reason,
    /no pull request for branch feat-x/,
  );
  assert.match(
    decideOne(entry(), ctx({ facts: () => readOk({ prs: [merged({ state: "OPEN" })] }) })).reason,
    /pull request #42 is open/,
  );
  assert.match(
    decideOne(entry(), ctx({ facts: () => readOk({ prs: [merged({ state: "CLOSED" })] }) })).reason,
    /pull request #42 is closed/,
  );
});

test("US-DEV-08 commits after the merged head keep the worktree, so unpushed work is never removed", () => {
  const out = decideOne(entry(), ctx({ facts: () => readOk({ head: "ffff999" }) }));
  assert.equal(out.action, "keep");
  assert.match(out.reason, /commits after the merged head of pull request #42/);
});

test("US-DEV-08 a worktree whose git or gh read fails is kept, with the first line of the error", () => {
  const out = decideOne(
    entry(),
    ctx({
      facts: () => {
        throw new Error("gh: HTTP 502\nsecond line");
      },
    }),
  );
  assert.equal(out.action, "keep");
  assert.equal(out.reason, "cannot be read, so kept: gh: HTTP 502");
});

test("US-DEV-08 the porcelain list gives path, branch, detached, locked and prunable per worktree, main first", () => {
  const porcelain = [
    "worktree /repo",
    "HEAD 111",
    "branch refs/heads/dev",
    "",
    "worktree /repo/.worktrees/feat-x",
    "HEAD 222",
    "branch refs/heads/feat-x",
    "locked reason text",
    "",
    "worktree /repo/.worktrees/old",
    "HEAD 333",
    "detached",
    "prunable gitdir file points to non-existent location",
    "",
  ].join("\n");
  const list = parseWorktreeList(porcelain);
  assert.deepEqual(
    list.map((e) => [e.path, e.branch, e.detached, e.locked, e.prunable]),
    [
      ["/repo", "dev", false, false, false],
      ["/repo/.worktrees/feat-x", "feat-x", false, true, false],
      ["/repo/.worktrees/old", null, true, false, true],
    ],
  );
});

test("US-DEV-08 a branch with a merged pull request decides over a newer open one with the same head", () => {
  const pr = pullRequestOf([merged({ number: 50, state: "OPEN" }), merged({ number: 42 })]);
  assert.equal(pr.number, 42);
  assert.equal(pullRequestOf([]), null);
});

// The whole run with a fake git: the commands it sends are recorded, so the order and the absence of --force are checked.
function fakeGit(worktreePorcelain, statusByPath = {}, failRemove = false) {
  const calls = [];
  const git = (args, cwd) => {
    calls.push([args.join(" "), cwd]);
    if (args[0] === "worktree" && args[1] === "list") return worktreePorcelain;
    if (args[0] === "rev-parse" && args[1] === "--show-toplevel") return `${MAIN}\n`;
    if (args[0] === "status") return statusByPath[cwd] ?? "";
    if (args[0] === "rev-parse" && args[1] === "HEAD") return `${HEAD}\n`;
    if (args[0] === "worktree" && args[1] === "remove") {
      if (failRemove) throw new Error("fatal: '/repo/.worktrees/feat-x' contains modified files");
      return "";
    }
    if (args[0] === "update-ref") return "";
    throw new Error(`unexpected git ${args.join(" ")}`);
  };
  return { git, calls };
}
const PORCELAIN = [
  `worktree ${MAIN}`,
  "HEAD 111",
  "branch refs/heads/dev",
  "",
  `worktree ${WT}`,
  `HEAD ${HEAD}`,
  "branch refs/heads/feat-x",
  "",
].join("\n");
const ghMerged = () => [merged()];

test("US-DEV-08 without APPLY the run lists what it would remove and removes nothing", () => {
  const { git, calls } = fakeGit(PORCELAIN);
  const logs = [];
  const code = clean({
    apply: false,
    git,
    gh: ghMerged,
    exists: () => true,
    canonical: (p) => p,
    cwds: () => [],
    now: () => NOW,
    log: (line) => logs.push(line),
    err: (line) => logs.push(`ERR ${line}`),
  });
  assert.equal(code, 0);
  assert.ok(
    logs.some((l) => l.startsWith(`would remove ${WT} (feat-x)`)),
    logs.join("\n"),
  );
  assert.ok(
    !calls.some(([args]) => args.startsWith("worktree remove") || args.startsWith("update-ref")),
  );
});

test("US-DEV-08 with APPLY the worktree goes by git worktree remove without --force, then the branch only at its merged head", () => {
  const { git, calls } = fakeGit(PORCELAIN);
  const logs = [];
  const code = clean({
    apply: true,
    git,
    gh: ghMerged,
    exists: () => true,
    canonical: (p) => p,
    cwds: () => [],
    now: () => NOW,
    log: (line) => logs.push(line),
    err: (line) => logs.push(`ERR ${line}`),
  });
  assert.equal(code, 0, logs.join("\n"));
  const actions = calls
    .map(([args]) => args)
    .filter((a) => a.startsWith("worktree remove") || a.startsWith("update-ref"));
  assert.deepEqual(actions, [`worktree remove ${WT}`, `update-ref -d refs/heads/feat-x ${HEAD}`]);
  assert.ok(!calls.some(([args]) => args.includes("--force")));
});

test("US-DEV-08 a worktree that git refuses to remove keeps its branch and the run exits 1", () => {
  const { git, calls } = fakeGit(PORCELAIN, {}, true);
  const logs = [];
  const code = clean({
    apply: true,
    git,
    gh: ghMerged,
    exists: () => true,
    canonical: (p) => p,
    cwds: () => [],
    now: () => NOW,
    log: (line) => logs.push(line),
    err: (line) => logs.push(`ERR ${line}`),
  });
  assert.equal(code, 1);
  assert.ok(logs.some((l) => l.startsWith(`ERR not removed ${WT}: fatal`)));
  assert.ok(!calls.some(([args]) => args.startsWith("update-ref")));
});

test("US-DEV-08 the main checkout is never a candidate, whatever gh says about dev", () => {
  const { git, calls } = fakeGit(PORCELAIN);
  const logs = [];
  clean({
    apply: true,
    git,
    gh: () => [merged({ number: 1 })],
    exists: () => true,
    canonical: (p) => p,
    cwds: () => [],
    now: () => NOW,
    log: (line) => logs.push(line),
    err: (line) => logs.push(`ERR ${line}`),
  });
  assert.ok(logs.some((l) => l.startsWith(`keep ${MAIN}: the main checkout is never removed`)));
  assert.ok(!calls.some(([args]) => args === `worktree remove ${MAIN}`));
});

test("US-DEV-08 the command runs in the real git and removes a merged worktree of a scratch repository only with APPLY", () => {
  const root = mkdtempSync(path.join(tmpdir(), "worktree-clean-"));
  try {
    const repo = path.join(root, "repo");
    const wt = path.join(repo, ".worktrees", "feat-x");
    const run = (args, cwd = repo) =>
      spawnSync("git", args, { cwd, encoding: "utf8", env: noGitEnv() });
    mkdirSync(repo, { recursive: true });
    run(["init", "-q", "-b", "dev"]);
    run(["config", "user.email", "t@example.invalid"]);
    run(["config", "user.name", "t"]);
    writeFileSync(path.join(repo, "a.txt"), "a\n");
    writeFileSync(path.join(repo, ".gitignore"), ".worktrees/\nnode_modules/\n*.dump\n");
    run(["add", "a.txt", ".gitignore"]);
    run(["commit", "-q", "-m", "init"]);
    run(["worktree", "add", "-q", "-b", "feat-x", wt]);
    writeFileSync(path.join(wt, "b.txt"), "b\n");
    run(["add", "b.txt"], wt);
    run(["commit", "-q", "-m", "feat"], wt);
    const head = run(["rev-parse", "HEAD"], wt).stdout.trim();
    const fakeBin = path.join(root, "bin");
    mkdirSync(fakeBin);
    const ghPath = path.join(fakeBin, "gh");
    writeFileSync(
      ghPath,
      `#!/bin/sh\nprintf '[{"number":7,"state":"MERGED","headRefOid":"${head}","mergedAt":"2020-01-01T00:00:00Z"}]'\n`,
      { mode: 0o755 },
    );
    const script = (apply) =>
      spawnSync(process.execPath, [cli], {
        cwd: repo,
        encoding: "utf8",
        env: {
          ...noGitEnv(),
          PATH: `${fakeBin}:${process.env.PATH}`,
          APPLY: apply,
        },
      });
    mkdirSync(path.join(wt, "node_modules"));
    writeFileSync(path.join(wt, "node_modules", "x.js"), "x\n");
    const dump = path.join(wt, "db.dump");
    writeFileSync(dump, "x\n");
    const kept = script("1");
    assert.match(kept.stdout, /keep .*feat-x: ignored files that nothing rebuilds: db\.dump/);
    assert.ok(run(["worktree", "list"]).stdout.includes(wt), "an ignored dump keeps the worktree");
    rmSync(dump);
    const dry = script("0");
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(
      dry.stdout,
      /would remove .*feat-x \(feat-x\): pull request #7 merged at this commit/,
    );
    assert.ok(run(["worktree", "list"]).stdout.includes(wt), "APPLY=0 removes nothing");
    const applied = script("1");
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(applied.stdout, /removed .*feat-x/);
    assert.ok(!run(["worktree", "list"]).stdout.includes(wt), "the worktree is gone");
    assert.equal(run(["branch", "--list", "feat-x"]).stdout.trim(), "", "the branch is gone");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The git variables of an outer hook would point the scratch repository at another checkout, so they are dropped.
function noGitEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
}
