// Tests of the time budget of the Bash gate (US-QG-07, issue 3431, round 4 finding 5): a check whose git calls are slow ends within 17 s
// and refuses with the budget reason, before Claude Code's 20 s hook limit (.claude/settings.json) cancels the hook; a cancelled
// PreToolUse hook would not block the command. Real git in a temporary repository; the git on the PATH waits 2.5 s per call, under the
// 3 s cap of one call, so the budget (not one call's cap) ends the check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("./run.mjs", import.meta.url));
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);
const HOOK_LIMIT_MS = 20000;
const BUDGET_END_MS = 17000;

const git = (cwd, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd,
    env: ENV,
    stdio: "ignore",
    encoding: "utf8",
  });

function repo(t) {
  const root = mkdtempSync(join(tmpdir(), "gate-budget-3431-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "Makefile"), "all:\n");
  mkdirSync(join(root, ".claude/hooks"), { recursive: true });
  writeFileSync(join(root, ".claude/hooks/rules.test.mjs"), "// test\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "init"]);
  git(root, ["update-ref", "refs/remotes/origin/dev", "HEAD"]);
  return root;
}

// One hook call with a git on the PATH that waits 2.5 s before it runs the real git (found by its absolute path).
function slowCall(t, root, event, input) {
  const bin = mkdtempSync(join(tmpdir(), "slow-git-3431-"));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  writeFileSync(join(bin, "git"), `#!/bin/sh\nsleep 2.5\nexec "${real}" "$@"\n`, { mode: 0o755 });
  const started = Date.now();
  const result = spawnSync("node", [HOOK, event], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: root,
      tool_input: { command: "git status" },
      transcript_path: "/x/projects/p/main.jsonl",
      ...input,
    }),
    env: { ...ENV, PATH: `${bin}:${ENV.PATH}`, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    timeout: HOOK_LIMIT_MS * 2,
  });
  const ms = Date.now() - started;
  assert.equal(result.status, 0, `the hook exits 0: ${result.stderr}`);
  // Round 6 (fault of the helper): a check that answers must not also write an error to stderr.
  assert.equal(result.stderr, "", "the check writes nothing on stderr");
  assert.ok(ms < BUDGET_END_MS, `the check ends in ${ms} ms, under ${BUDGET_END_MS} ms`);
  const out = JSON.parse(result.stdout);
  return out.hookSpecificOutput ?? out;
}

test("US-QG-07, issue 3431 (round 4, finding 5): a slow Bash check before a command is refused with the budget reason within 17 s", (t) => {
  const answer = slowCall(t, repo(t), "guard-bash", {});
  assert.equal(answer.permissionDecision, "deny", JSON.stringify(answer));
  assert.match(answer.permissionDecisionReason, /time budget/);
});

test("US-QG-07, issue 3431 (round 4, finding 5): a slow Bash check after a command blocks with the budget reason within 17 s", (t) => {
  const answer = slowCall(t, repo(t), "after-bash", {});
  assert.equal(answer.decision, "block", JSON.stringify(answer));
  assert.match(answer.reason, /time budget/);
});
