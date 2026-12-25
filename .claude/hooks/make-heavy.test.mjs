// Tests for the command that `make heavy RUN="…"` runs (US-QG-07, issue 3151): the RUN is judged as a direct command, in the
// folder make runs it in, by the Bash net (rules.mjs), the main checkout guard (main-checkout.mjs) and the gate-file writes
// (bash-writes.mjs). Pure: the places and the gate files are fixed here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashGateWrite } from "./bash-writes.mjs";
import { makeCommand, simpleWordLists } from "./make-heavy.mjs";
import { mainCheckoutRefusal } from "./main-checkout.mjs";
import { judgeCommand } from "./rules.mjs";
import { tokenize } from "./shell-words.mjs";

// The main checkout /repo and its linked worktree /repo/.worktrees/x, for the rules and the guard.
const MAIN = "/repo";
const WT = "/repo/.worktrees/x";
const WORKTREE = { cwd: WT, main: MAIN, linked: [WT] };
const decision = (command, where = WORKTREE) => judgeCommand(command, where)?.decision ?? "none";
const FOLDERS = new Set([
  MAIN,
  WT,
  "/repo/app",
  "/repo/.claude/hooks",
  "/repo/.worktrees",
  "/repo/.worktrees/x/app",
]);
const placeIn = (cwd) => ({
  cwd,
  main: MAIN,
  linked: [WT],
  isFolder: (p) => FOLDERS.has(p),
  realpath: (p) => p,
});
const guardRefused = (command, cwd) => mainCheckoutRefusal(command, placeIn(cwd)) !== null;

// The gate files: everything under /repo/.claude/ that is no gate test, and the Makefile.
const isGate = (p) =>
  (p.startsWith("/repo/.claude/") && !p.endsWith(".test.mjs")) || p === "/repo/Makefile";
const verdict = (command, cwd = MAIN, subagent = false) =>
  bashGateWrite(command, cwd, isGate, {
    subagent,
    readScript: () => "",
    mainCheckout: MAIN,
    linkedWorktrees: [WT],
  });
const words = (text) => simpleWordLists(text).map((list) => list.map((w) => w.value));

// The commands a daily run needs (the brief's list): none of them may be refused or asked, from the main session or a subagent.
const DAILY = [
  `make -C ${WT} heavy RUN="cd app/packages/db && pnpm exec vitest run packages/db/src/x.test.ts --maxWorkers=3"`,
  `make heavy RUN="pnpm run test:tools"`,
  `make -C ${WT} heavy RUN="make device-check SCREEN=lists-objectrow"`,
  `make heavy RUN="cd app/packages/e2e && E2E_WEB_BUILD=1 pnpm exec playwright test tests/x.spec.ts --project=mobil"`,
  `make heavy RUN="pnpm run build && pnpm run bundle-budget"`,
  `make heavy RUN="cd app && pnpm run ci:tests:db"`,
  `RUN="pnpm run test:tools" make heavy`,
  `make heavy HEAVY_LOCK_WAIT=600 RUN="pnpm run test:tools"`,
];

test("US-QG-07, issue 3151: the daily heavy commands pass the Bash net and the gate-file check, from the main session and a subagent", () => {
  for (const command of DAILY) {
    assert.equal(decision(command), "none", command);
    assert.equal(verdict(command, WT), null, command);
    assert.equal(verdict(command, WT, true), null, command);
    assert.equal(guardRefused(command, WT), false, command);
  }
});

test("US-QG-07, issue 3151: make ds-snapshots in a RUN passes for the main session; a subagent is refused as before", () => {
  const command = `make -C ${WT} heavy RUN="make ds-snapshots"`;
  assert.equal(decision(command), "none");
  assert.equal(verdict(command, WT), null);
  assert.equal(verdict(command, WT, true)?.decision, "deny");
  // The same answer as the direct command, for both actors.
  assert.equal(verdict("make ds-snapshots", WT)?.decision ?? null, null);
  assert.equal(verdict("make ds-snapshots", WT, true)?.decision, "deny");
  // The other make writers keep their question.
  assert.equal(verdict('make heavy RUN="make format"', MAIN)?.decision, "ask");
});

// Harmful commands: the RUN form gets the answer of the direct command, in the Bash net and in the gate-file check.
const HARMFUL = [
  "git push origin dev",
  "gh pr merge 1",
  "cat app/.env",
  "cat app/.env.worktree",
  "cp /tmp/x .claude/settings.json",
  "echo hi > .claude/settings.json",
  "rm -rf app/packages",
  "git reset --hard",
  "tee .claude/settings.json",
  "sed -i s/a/b/ .claude/settings.json",
  "bash -c 'echo x > .claude/settings.json'",
  "npx prettier --write .claude/settings.json",
  "cd .claude/hooks && echo x > ../settings.json",
  "cat README.md > .claude/settings.json",
  "ls ; git push origin dev",
  "git config core.hooksPath /tmp/x",
];
const quoted = (command) => (command.includes("'") ? `"${command}"` : `'${command}'`);

test("US-QG-07, issue 3151: a harmful command inside RUN gets the same answer as the same command typed directly", () => {
  for (const command of HARMFUL) {
    const direct = decision(command);
    const directGate = verdict(command, MAIN)?.decision ?? "none";
    assert.ok(
      direct !== "none" || directGate !== "none",
      `${command} must be refused or asked as a direct command`,
    );
    assert.equal(decision(`make heavy RUN=${quoted(command)}`), direct, command);
    assert.equal(decision(`make -C ${WT} heavy RUN=${quoted(command)}`), direct, command);
    for (const subagent of [false, true]) {
      const answer = verdict(command, MAIN, subagent)?.decision ?? null;
      assert.equal(
        verdict(`make heavy RUN=${quoted(command)}`, MAIN, subagent)?.decision ?? null,
        answer,
        command,
      );
    }
  }
});

test("US-QG-07, issue 3151: a refused RUN is refused when the make command is in another folder of the same line", () => {
  assert.equal(decision(`cd ${WT} && make heavy RUN="git push origin dev"`), "deny");
  assert.equal(decision(`make heavy RUN="git push origin dev" && ls`), "deny");
  assert.equal(decision(`(make heavy RUN="gh pr merge 1")`), "deny");
  assert.equal(decision(`make heavy RUN="ls" 2> /dev/null && git push origin dev`), "deny");
});

test("US-QG-07, issue 3151: the env read check sees a .env file named inside a RUN, whatever the quotes", () => {
  assert.equal(decision(`make heavy RUN="cat app/.env"`), "deny");
  assert.equal(decision(`make heavy RUN='cat app/.env.worktree'`), "deny");
  assert.equal(decision(`RUN="cat app/.env" make heavy`), "deny");
});

test("US-QG-07, issue 3151: a RUN is judged in the folder make runs it in: -C moves the folder for the main checkout guard", () => {
  // A reset in the main checkout is refused whether the shell or -C names it, and a reset in the worktree is not.
  assert.equal(guardRefused(`make -C ${MAIN} heavy RUN='git reset --hard'`, WT), true);
  assert.equal(guardRefused(`make heavy RUN='git reset --hard'`, MAIN), true);
  assert.equal(guardRefused(`make -C ${WT} heavy RUN='git reset --hard'`, MAIN), false);
  assert.equal(guardRefused(`make heavy RUN='git reset --hard'`, WT), false);
  // The run itself may move into the worktree, as a cd does.
  assert.equal(guardRefused(`make -C ${MAIN} heavy RUN='cd ${WT} && git reset --hard'`, WT), false);
  assert.equal(guardRefused(`make -C ${WT} heavy RUN='cd ${MAIN} && git clean -fd'`, WT), true);
  // -C is applied to the folder the shell is in: a relative -C from the worktree reaches the worktree's app folder.
  assert.equal(guardRefused(`make -C app heavy RUN='git reset --hard'`, WT), false);
  assert.equal(guardRefused(`make -C .. heavy RUN='git reset --hard'`, `${WT}/app`), false);
});

test("US-QG-07, issue 3151: an unknown -C folder refuses a RUN that resets, as the same line with cd does", () => {
  const viaMake = guardRefused(`make -C "$D" heavy RUN='git reset --hard'`, WT);
  const viaCd = guardRefused(`cd "$D" && git reset --hard`, WT);
  assert.equal(viaMake, viaCd);
  assert.equal(viaMake, true);
});

test("US-QG-07, issue 3151: a write inside RUN is judged in the folder of -C, and make does not move the shell", () => {
  assert.equal(verdict(`make heavy RUN='echo x > .claude/settings.json'`, MAIN)?.decision, "deny");
  assert.equal(
    verdict(`make -C .claude/hooks heavy RUN='echo x > settings.json'`, MAIN)?.decision,
    "deny",
  );
  assert.equal(
    verdict(`make -C /repo/app heavy RUN='echo x > ../.claude/settings.json'`, MAIN)?.decision,
    "deny",
  );
  assert.equal(verdict(`make -C /repo/app heavy RUN='echo x > settings.json'`, MAIN), null);
  // The shell stays in /repo: the write after make is judged there, not in the folder make used.
  assert.equal(verdict(`make -C .claude heavy RUN='true'; echo x > settings.json`, MAIN), null);
  assert.equal(
    verdict(`make -C .claude heavy RUN='true'; echo x > .claude/settings.json`, MAIN)?.decision,
    "deny",
  );
  // Two -C options apply in turn, as two cds would.
  assert.equal(
    verdict(`make -C .claude -C hooks heavy RUN='echo x > settings.json'`, MAIN)?.decision,
    "deny",
  );
});

test("US-QG-07, issue 3151: a -C folder the hook cannot read asks from the main session and is refused for a subagent", () => {
  const command = `make -C "$D" heavy RUN='echo x > settings.json'`;
  const direct = `cd "$D" && echo x > settings.json`;
  assert.equal(verdict(command, MAIN)?.decision, "ask");
  assert.equal(verdict(command, MAIN, true)?.decision, "deny");
  assert.equal(verdict(command, MAIN)?.decision, verdict(direct, MAIN)?.decision);
  assert.equal(verdict(command, MAIN, true)?.decision, verdict(direct, MAIN, true)?.decision);
});

test("US-QG-07, issue 3151: a RUN that cannot be read gets the answer of the same unreadable direct command", () => {
  const unreadable = `echo "unclosed`;
  assert.equal(decision(`make heavy RUN="unclosed`), decision(unreadable));
  assert.equal(
    verdict(`make heavy RUN="unclosed`, MAIN, true)?.decision ?? null,
    verdict(unreadable, MAIN, true)?.decision ?? null,
  );
});

test("US-QG-07, issue 3151: a RUN nested too deep is refused, not passed", () => {
  const result = judgeCommand(`make heavy RUN="pnpm run test:tools"`, { ...WORKTREE, depth: 8 });
  assert.equal(result?.decision, "deny");
  assert.match(result.reason, /nests too deep/);
});

test("US-QG-07, issue 3151: simpleWordLists splits a line into simple commands and leaves the redirection targets out", () => {
  assert.deepEqual(words(`cd app && make -C y heavy RUN="a b" > log 2>&1 ; ls`), [
    ["cd", "app"],
    ["make", "-C", "y", "heavy", "RUN=a b"],
    ["ls"],
  ]);
  assert.deepEqual(words(`(make heavy)`), [["make", "heavy"]]);
});

test("US-QG-07, issue 3151: makeCommand reads the RUN values, the -C folders and the options of make", () => {
  const make = (text) => makeCommand(tokenize(text).filter((t) => t.op === undefined && !t.redir));
  assert.deepEqual(
    make(`RUN="pnpm test" make heavy`).runs.map((r) => r.value),
    ["pnpm test"],
  );
  assert.deepEqual(
    make(`make heavy RUN='a b' HEAVY_LOCK_WAIT=60`).runs.map((r) => r.value),
    ["a b"],
  );
  assert.deepEqual(
    make(`make -C /a heavy`).dirs.map((d) => d.value),
    ["/a"],
  );
  assert.deepEqual(
    make(`make -C /a -C b heavy`).dirs.map((d) => d.value),
    ["/a", "b"],
  );
  assert.deepEqual(
    make(`make -sC /a heavy`).dirs.map((d) => d.value),
    ["/a"],
  );
  assert.deepEqual(
    make(`make -C/a heavy`).dirs.map((d) => d.value),
    ["/a"],
  );
  assert.deepEqual(
    make(`make --directory=/a heavy`).dirs.map((d) => d.value),
    ["/a"],
  );
  assert.deepEqual(
    make(`make --directory /a heavy`).dirs.map((d) => d.value),
    ["/a"],
  );
  // -f and -j do not take the next word as a folder; -j4 is one word.
  assert.deepEqual(make(`make -f Makefile -j4 heavy`).dirs, []);
  assert.equal(make(`make -f -C /a heavy`).dirs.length, 0);
  assert.equal(make(`make -j heavy`).unknownFolder, false);
  assert.equal(make(`make $OPT heavy RUN=x`).unknownFolder, true);
  assert.equal(make(`make -C "$D" heavy`).unknownFolder, true);
  assert.equal(make(`make -C$D heavy`).unknownFolder, true);
  assert.equal(make(`make -C`).unknownFolder, true);
  assert.equal(make(`/usr/bin/make heavy RUN=x`).runs.length, 1);
  assert.equal(make(`echo make heavy RUN=x`), null);
  assert.equal(make(`cd app`), null);
});
