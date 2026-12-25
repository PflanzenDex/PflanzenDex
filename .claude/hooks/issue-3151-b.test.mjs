// Issue 3151, part B (round 3): item f (arithmetic `$((…))` with a substitution) and item g (prettier `--cache-location`).
// Item c has its own test file (item-c.test.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { bashGateWrite } from "./bash-writes.mjs";
import { judgeCommand } from "./rules.mjs";

const MAIN = "/repo";
const WT = "/repo/.worktrees/x";
// The gate files of the main checkout and of the linked worktree (a relative Makefile in the worktree is its own gate file).
const isGate = (p) =>
  [MAIN, WT].some(
    (root) =>
      p === `${root}/Makefile` || (p.startsWith(`${root}/.claude/`) && !p.endsWith(".test.mjs")),
  );
const STRICTNESS = { allow: 0, ask: 1, deny: 2 };

// The answer of run.mjs guard-bash: judgeCommand, then the gate check unless judgeCommand denies; the stricter answer wins.
function answer(command, { cwd = WT, subagent = false } = {}) {
  const where = { cwd, main: MAIN, linked: [WT] };
  const verdict = judgeCommand(command, where);
  const gate =
    verdict?.decision === "deny"
      ? null
      : bashGateWrite(command, cwd, isGate, {
          subagent,
          gatePaths: [],
          checkouts: [WT, MAIN],
          mainCheckout: MAIN,
          linkedWorktrees: [WT],
          judgeWritten: (text) => judgeCommand(text, where),
          readScript: () => undefined,
        });
  if (gate && (!verdict || STRICTNESS[gate.decision] > STRICTNESS[verdict.decision]))
    return gate.decision;
  return verdict?.decision ?? "allow";
}

test("US-QG-07, issue 3151: arithmetic whose inner parenthesis closes before the outer one is judged as the substitutions it holds (item f)", () => {
  const command = "echo $((echo x > $(echo Makefile)); (date))";
  assert.equal(answer(command), "ask", "the write to a computed path asks the main session");
  assert.equal(answer(command, { subagent: true }), "deny", "and is refused for a subagent");
});

test("US-QG-07, issue 3151: plain arithmetic passes, with and without a harmless substitution in it (item f, harmless)", () => {
  assert.equal(answer("echo $(( 1 + 2 ))"), "allow", "plain arithmetic");
  assert.equal(answer("echo $(( $(date +%s) + 1 ))"), "allow", "a harmless substitution");
});

test("US-QG-07, issue 3151: prettier writes the cache file of --cache-location with or without --write, so a gate file there is refused (item g)", () => {
  assert.equal(
    answer("prettier --cache --cache-location Makefile app/x.ts"),
    "deny",
    "separate value",
  );
  assert.equal(
    answer("prettier --cache --cache-location=Makefile app/x.ts"),
    "deny",
    "value after =",
  );
  assert.equal(
    answer("prettier --cache --cache-location=Makefile app/x.ts", { subagent: true }),
    "deny",
    "subagent",
  );
  assert.equal(
    answer("prettier --write --cache-location /repo/Makefile app/x.ts"),
    "deny",
    "with --write",
  );
});

test("US-QG-07, issue 3151: a cache file outside the gate passes, and a --config value that prettier reads passes (item g, harmless)", () => {
  assert.equal(
    answer("prettier --cache --cache-location /tmp/hook-holes-3151/cache.json app/x.ts"),
    "allow",
    "cache outside",
  );
  assert.equal(
    answer("prettier --write --config app/.prettierrc.json app/x.ts"),
    "allow",
    "config read, file written",
  );
});

test("US-QG-07, issue 3151: a file operand that prettier --write names is still written, and so refused when it is a gate file (item g, harmful twin)", () => {
  assert.equal(answer("prettier --write /repo/Makefile"), "deny", "gate operand");
});
