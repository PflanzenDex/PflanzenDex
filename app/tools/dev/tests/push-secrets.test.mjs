// QG-S1, US-DEV-02 (issue 3465): a push scans the commits it publishes, not the unpushed commits of other worktrees. The real
// tools/lint/gitleaks.sh and the real .githooks/pre-push run in a sandbox. A fake gitleaks lists the commits that its options
// select and fails when one of them has "SECRET" in its message, so the test needs no download.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const HOOKS = path.join(REPO, ".githooks");
const SCRIPT = path.join("tools", "lint", "gitleaks.sh");
const UNKNOWN = "0123456789012345678901234567890123456789";
const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};
// The real gitleaks reads `git log -p -U0 <--log-opts>`, or `--full-history --all --diff-filter=tuxdb` without the option.
const FAKE_GITLEAKS = `#!/usr/bin/env bash
opts="--all"
while [ $# -gt 0 ]; do [ "$1" = --log-opts ] && opts="$2"; shift; done
git log -p -U0 --format='subject: %s' $opts | sed -n 's/^subject: //p' > "$SCAN_LOG"
! grep -q SECRET "$SCAN_LOG"
`;
const FAKE_MAKE = "#!/bin/sh\nexec bash tools/lint/gitleaks.sh\n";

const sandboxes = [];
after(() => {
  for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true });
});

// The variables of an outer git hook and of CI are dropped, so only the sandbox decides.
const DROPPED = new Set(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "CI", "SECRETS_COMMITS"]);
function run(sb, cmd, args, extra = {}) {
  const base = Object.entries({ ...process.env, ...GIT_ENV }).filter(
    ([name]) => !DROPPED.has(name),
  );
  const env = {
    ...Object.fromEntries(base),
    PATH: `${sb.bin}${path.delimiter}${process.env.PATH}`,
    SCAN_LOG: sb.scanLog,
    ...extra,
  };
  return spawnSync(cmd, args, { cwd: sb.repo, env, encoding: "utf8" });
}

function git(sb, ...args) {
  const out = run(sb, "git", args);
  assert.equal(out.status, 0, `git ${args.join(" ")}: ${out.stderr}`);
  return out.stdout.trim();
}

// Each commit adds a file, because gitleaks reads only commits with a change.
function addFile(sb, message) {
  writeFileSync(path.join(sb.repo, `${message.replaceAll(" ", "-")}.txt`), "change\n");
  git(sb, "add", "-A");
  git(sb, "commit", "-q", "-m", message);
  return git(sb, "rev-parse", "HEAD");
}

function commit(sb, branch, message) {
  git(sb, "checkout", "-q", "-B", branch, "origin/dev");
  return addFile(sb, message);
}

// A remote with dev, and a checkout that holds the scripts under test.
function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), "push-secrets-"));
  sandboxes.push(dir);
  const sb = {
    bin: path.join(dir, "bin"),
    repo: path.join(dir, "repo"),
    scanLog: path.join(dir, "scan.log"),
  };
  mkdirSync(sb.bin);
  mkdirSync(path.join(sb.repo, "tools", "lint"), { recursive: true });
  const gitleaks = path.join(sb.bin, "gitleaks");
  writeFileSync(gitleaks, FAKE_GITLEAKS, { mode: 0o755 });
  writeFileSync(path.join(sb.bin, "make"), FAKE_MAKE, { mode: 0o755 });
  copyFileSync(path.join(REPO, SCRIPT), path.join(sb.repo, SCRIPT));
  writeFileSync(
    path.join(sb.repo, "tools", "lint", "tool.sh"),
    `#!/usr/bin/env bash\necho "${gitleaks}"\n`,
    { mode: 0o755 },
  );
  // What need_setup of the hook asks for before `make gates`.
  const supply = path.join(sb.repo, "app", "tools", "check", "delivery", "supply");
  mkdirSync(path.join(sb.repo, "app", "node_modules"), { recursive: true });
  mkdirSync(supply, { recursive: true });
  writeFileSync(path.join(supply, "check-deps.mjs"), "process.exit(0);\n");
  git(sb, "init", "-q", "-b", "dev");
  git(sb, "init", "--bare", "-q", path.join(dir, "origin.git"));
  git(sb, "init", "--bare", "-q", path.join(dir, "other.git"));
  git(sb, "add", "-A");
  git(sb, "commit", "-q", "-m", "init");
  git(sb, "remote", "add", "origin", path.join(dir, "origin.git"));
  git(sb, "remote", "add", "other", path.join(dir, "other.git"));
  git(sb, "push", "-q", "origin", "dev");
  return sb;
}

const scan = (sb, extra) => run(sb, "bash", [SCRIPT], extra);
const push = (sb, ...args) => run(sb, "git", ["-c", `core.hooksPath=${HOOKS}`, "push", ...args]);
const scanned = (sb) =>
  existsSync(sb.scanLog)
    ? readFileSync(sb.scanLog, "utf8").trim().split("\n").filter(Boolean)
    : null;

test("QG-S1: a push is not stopped by an unpushed commit of another branch", () => {
  const sb = sandbox();
  commit(sb, "other-worktree", "SECRET of another branch");
  commit(sb, "claim-a", "mine");
  const out = push(sb, "origin", "claim-a");
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(scanned(sb), ["mine"]);
});

test("QG-S1: a secret in any pushed commit stops the push, a removed one included", () => {
  const sb = sandbox();
  commit(sb, "claim-b", "SECRET added");
  addFile(sb, "secret removed");
  const out = push(sb, "origin", "claim-b");
  assert.notEqual(out.status, 0);
  assert.match(out.stderr, /QG-S1: secret found/);
  assert.deepEqual(scanned(sb), ["secret removed", "SECRET added"]);
});

test("QG-S1: every ref of a push is scanned, and a deleted ref names no commit", () => {
  const sb = sandbox();
  git(sb, "push", "-q", "origin", "dev:refs/heads/old");
  commit(sb, "claim-c", "first");
  commit(sb, "claim-d", "second");
  const out = push(sb, "origin", ":old", "claim-c", "claim-d");
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(scanned(sb).sort(), ["first", "second"]);
});

test("QG-S1: a push to another remote than origin scans the full history", () => {
  const sb = sandbox();
  commit(sb, "claim-e", "mine");
  const out = push(sb, "other", "claim-e");
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(scanned(sb).sort(), ["init", "mine"]);
});

test("QG-S1: the scan by hand and in CI reads the full history", () => {
  const sb = sandbox();
  commit(sb, "other-worktree", "SECRET of another branch");
  const sha = commit(sb, "claim-f", "mine");
  assert.notEqual(scan(sb).status, 0);
  assert.equal(scan(sb, { SECRETS_COMMITS: sha }).status, 0);
  assert.notEqual(scan(sb, { SECRETS_COMMITS: sha, CI: "true" }).status, 0);
});

for (const [name, value] of [
  ["an unknown commit", UNKNOWN],
  ["a value that is no commit hash", "--max-count=0"],
  ["an abbreviated hash", UNKNOWN.slice(0, 12)],
  ["blanks only", "  "],
]) {
  test(`QG-S1: ${name} in SECRETS_COMMITS fails and scans nothing`, () => {
    const sb = sandbox();
    const out = scan(sb, { SECRETS_COMMITS: value });
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, /nothing was scanned/);
    assert.equal(scanned(sb), null);
  });
}
