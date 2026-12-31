// Tests for the holes of round 3 of issue 3151 (US-QG-07): the Bash net judges what `make heavy RUN="…"` runs and what a command
// writes before it runs. Each fix has a harmless command that passes and harmful twins that ask or are refused. The pure tests read
// no file; the wiring test starts the hook as Claude Code does, with the request on stdin.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { bashGateWrite } from "./bash-writes.mjs";
import { mainCheckoutRefusal } from "./main-checkout.mjs";
import { judgeCommand } from "./rules.mjs";

const MAIN = "/repo";
const WT = "/repo/.worktrees/x";
const isGate = (p) =>
  (p.startsWith("/repo/.claude/") && !p.endsWith(".test.mjs")) || p === "/repo/Makefile";
const STRICTNESS = { allow: 0, ask: 1, deny: 2 };

// The answer of the Bash net (run.mjs guard-bash): judgeCommand, then the gate check unless judgeCommand denies; the stricter wins.
function answer(command, { cwd = WT, subagent = false, readScript = () => undefined } = {}) {
  const verdict = judgeCommand(command, { cwd, main: MAIN, linked: [WT] });
  const gate =
    verdict?.decision === "deny"
      ? null
      : bashGateWrite(command, cwd, isGate, {
          subagent,
          gatePaths: [],
          checkouts: [WT, MAIN],
          mainCheckout: MAIN,
          linkedWorktrees: [WT],
          judgeWritten: (text, folder) =>
            judgeCommand(text, { cwd: folder, main: MAIN, linked: [WT] }),
          readScript,
        });
  if (gate && (!verdict || STRICTNESS[gate.decision] > STRICTNESS[verdict.decision]))
    return gate.decision;
  return verdict?.decision ?? "allow";
}

const H = `${WT}/app/h.sh`;

test("US-QG-07, issue 3151: a heredoc script that the same command runs passes only when its quoted text is harmless (heredoc holes)", () => {
  assert.equal(answer(`cat > ${H} <<'EOF'\necho hi\nEOF\nbash ${H}`), "allow");
  assert.equal(answer(`cat > ${H} <<'EOF'\ngit push origin dev\nEOF\nbash ${H}`), "deny");
  assert.equal(answer(`cat > ${H} <<'EOF'\necho $HOME\nEOF\nbash ${H}`), "ask");
  assert.equal(answer(`cat /tmp/other.sh - > ${H} <<'EOF'\necho hi\nEOF\nbash ${H}`), "ask");
  assert.equal(
    answer(`cat <<'EOF' | sed 's/a/b/' > ${H}\ngit push origin dev\nEOF\nbash ${H}`),
    "ask",
  );
});

test("US-QG-07, issue 3151: a wrapper in front of make heavy RUN is judged like the RUN it runs (wrappers)", () => {
  for (const command of [
    `timeout 600 make heavy RUN="git push origin dev"`,
    `nice -n 5 make heavy RUN="git push origin dev"`,
    `env -i make heavy RUN="git push origin dev"`,
    `echo heavy | xargs make heavy RUN="git push origin dev"`,
  ])
    assert.equal(answer(command), "deny", command);
  assert.equal(answer(`timeout 600 make heavy RUN="pnpm run test:tools"`), "allow");
  assert.equal(answer(`env -i make heavy RUN="pnpm run test:tools"`), "allow");
});

test("US-QG-07, issue 3151: every assignment form of RUN is judged, anywhere in a command that runs make (RUN:=, RUN+=, export, RAW_RUN)", () => {
  for (const command of [
    `make heavy RUN:="git push origin dev"`,
    `make heavy RUN::="git push origin dev"`,
    `make heavy RUN+="git push origin dev"`,
    `make heavy RUN?="git push origin dev"`,
    `export RUN="git push origin dev"; make heavy`,
    `RAW_RUN="git push origin dev" make heavy`,
  ])
    assert.equal(answer(command), "deny", command);
  assert.equal(answer(`make heavy RUN:="pnpm run test:tools"`), "allow");
});

test("US-QG-07, issue 3151: a folder that the command fills is written with unknown text, so a script in it asks (folder overwrite)", () => {
  const F = `${WT}/app`;
  assert.equal(answer(`cp -r /tmp/new/. ${F}/; bash ${F}/old.sh`), "ask");
  assert.equal(answer(`rsync -a /tmp/new/ ${F}/; bash ${F}/old.sh`), "ask");
  assert.equal(answer(`tee ${F}/*.sh; bash ${F}/old.sh`), "ask");
  // Harmless twins: the folder is filled but nothing runs, or the script is written with its harmless text.
  assert.equal(answer(`cp -r /tmp/new/. ${F}/`), "allow");
  assert.equal(answer(`cat > ${H} <<'EOF'\necho hi\nEOF\nbash ${H}`), "allow");
});

test("US-QG-07, issue 3151: a name set to a literal path in the same command reads as that path, the shell's own names do not (item a)", () => {
  assert.equal(answer(`S=${WT}/app; echo y > $S/f.txt`), "allow");
  assert.equal(answer(`S=${MAIN}; echo x > $S/Makefile`), "deny");
  // PWD is set by the shell, so its value is not read: the main session asks, a subagent is refused.
  assert.equal(answer(`PWD=/tmp/s; cd .claude; echo x > $PWD/settings.json`), "ask");
  assert.equal(
    answer(`PWD=/tmp/s; cd .claude; echo x > $PWD/settings.json`, { subagent: true }),
    "deny",
  );
});

test("US-QG-07, issue 3151: a builtin that may set the name out of sight keeps the question, however it is quoted (item a)", () => {
  for (const setter of [
    `"." /tmp/set.sh`,
    `e\\val "$(cat /tmp/f)"`,
    `'ev'al "$(cat /tmp/f)"`,
    `X=eval; $X "$(cat /tmp/f)"`,
    `{eval,S\\=/repo}`,
    `re\\ad "$n" < /tmp/f`,
    `if re\\ad "$n" < /tmp/f; then true; fi`,
    `A=1 re\\ad "$n" < /tmp/f`,
    `builtin re\\ad "$n" < /tmp/f`,
    `printf '-v' "$n" z`,
    `printf "-v$n" z`,
    `declare "$(cat /tmp/f)"`,
    `export $(cat /tmp/f)`,
    `readonly "$(cat /tmp/f)"`,
    `echo \${!n:=/repo}`,
  ])
    assert.equal(answer(`S=/tmp/s; ${setter}; echo y > $S/Makefile`), "ask", setter);
  assert.equal(
    answer(`S=/tmp/s; cat <<E\n\${!n:=/repo}\nE\necho y > $S/Makefile`),
    "ask",
    "in a heredoc body",
  );
  // Harmless twins: a plain printf, a test and an if set nothing.
  assert.equal(answer(`S=/tmp/s; printf '%s\\n' "$x" > $S/a.txt`), "allow");
  assert.equal(
    answer(`S=/tmp/s; if [ -s $S/a.log ]; then head -n 3 $S/a.log > $S/b.log; fi`),
    "allow",
  );
});

test("US-QG-07, issue 3151: a quote in a comment or inside a substitution does not hide the name from the judge (item a)", () => {
  // In single quotes `$S` is a folder of that name below the current one, so the path is /repo/Makefile.
  assert.equal(answer(`S=/tmp/s; # don't\necho y > '$S/../Makefile'`, { cwd: MAIN }), "deny");
  assert.equal(answer(`S=/tmp/s; echo "$(echo y > '$S/../Makefile')"`, { cwd: MAIN }), "deny");
});

test("US-QG-07, issue 3151: a loop with literal words is read once per word, not next to a hidden setter (item a)", () => {
  assert.equal(answer(`for f in /tmp/s/a /tmp/s/b; do echo x > $f; done`), "allow");
  assert.equal(answer(`for f in Makefile a.md; do sed -i s/a/b/ $f; done`, { cwd: MAIN }), "deny");
  assert.equal(answer(`declare $x; for f in /tmp/s/a; do echo x > $f; done`), "ask");
});

test("US-QG-07, issue 3151: a program text with a wildcard is judged and does not stop the hook (replay of 2026-12-25)", () => {
  assert.equal(
    answer(`python3 -I - <<'E'\nt="- **First** (*.js)"\nopen(p,"w").write("a[0]?")\nE`),
    "allow",
  );
  assert.equal(
    answer(`python3 -I - <<'E'\nt="**x**"\nopen("/repo/Makefile","w").write(t)\nE`),
    "deny",
  );
});

test("US-QG-07, issue 3151: make heavy after `cd <worktree> &&` runs in that worktree (replay of 2026-12-25)", () => {
  const run = `make heavy RUN="make ds-snapshots"`;
  assert.equal(answer(`cd ${WT} && ${run}`, { cwd: MAIN }), "allow");
  assert.equal(answer(`cd ${WT} && ${run}`, { cwd: MAIN, subagent: true }), "deny");
  for (const command of [
    run,
    `cd "$X" && ${run}`,
    `cd ${WT} && make -C ${MAIN} heavy RUN="make ds-snapshots"`,
  ])
    assert.equal(answer(command, { cwd: MAIN }), "ask", command);
});

test("US-QG-07, issue 3151: a node script whose name the hook cannot read asks and no later operand takes its role (item 7)", () => {
  assert.equal(answer(`node $B/probe/probe.mjs ${H}`), "ask");
  assert.equal(
    answer(`node ${WT}/app/probe.mjs ${H}`, { readScript: () => "console.log(1)" }),
    "allow",
  );
});

test("US-QG-07, issue 3151: a test run that names a glob beside a file keeps its answer, a variable or a shell does not (replay of 2026-12-25)", () => {
  const known = { readScript: () => "console.log(1)" };
  assert.equal(answer(`node --test ${WT}/app/a*.test.mjs ${WT}/app/b.test.mjs`, known), "allow");
  assert.equal(answer(`node --test ${WT}/app/*.test.mjs`, known), "allow");
  assert.equal(answer(`node --test $B/*.test.mjs ${WT}/app/b.test.mjs`, known), "ask");
  assert.equal(
    answer(`node --test ${WT}/app/a*.test.mjs $B/b.test.mjs ${WT}/app/c.mjs`, known),
    "ask",
  );
  assert.equal(answer(`bash ${WT}/app/a*.sh ${H}`, { readScript: () => "echo hi" }), "ask");
});

test("US-QG-07, issue 3151: gmake heavy RUN is judged like make heavy RUN", () => {
  assert.equal(answer(`gmake heavy RUN="git push origin dev"`), "deny");
  assert.equal(answer(`gmake heavy RUN="pnpm run test:tools"`), "allow");
});

test("US-QG-07, issue 3151: make -C <folder> heavy runs its RUN in that folder, so the main checkout guard refuses a reset there (item 5)", () => {
  const place = (cwd) => ({
    cwd,
    main: MAIN,
    linked: [WT],
    isFolder: (p) => [MAIN, `${MAIN}/app`].includes(p),
    realpath: (p) => p,
  });
  assert.notEqual(
    mainCheckoutRefusal(`make -C app heavy RUN="git reset --hard"`, place(MAIN)),
    null,
  );
  assert.equal(
    mainCheckoutRefusal(`make -C app heavy RUN="pnpm run test:tools"`, place(MAIN)),
    null,
  );
});

test("US-QG-07, issue 3151: the kernel run of the db package and the make ds-snapshots RUN keep their daily answer (DAILY)", () => {
  const kernel = `timeout 600 make heavy RUN="cd app/packages/db && pnpm exec vitest run src/kernel --maxWorkers=3"`;
  assert.equal(answer(kernel), "allow");
  assert.equal(answer(kernel, { subagent: true }), "allow");
  assert.equal(answer(`make heavy RUN="make ds-snapshots"`), "allow");
  assert.equal(answer(`make heavy RUN="make ds-snapshots"`, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: make ds-snapshots in a linked worktree passes for the main session, in any of its spellings (owner point 1)", () => {
  assert.equal(answer(`make ds-snapshots`), "allow", "direct, in the worktree");
  assert.equal(answer(`make -C ${WT} ds-snapshots`, { cwd: MAIN }), "allow", "make -C worktree");
  assert.equal(answer(`cd ${WT} && make ds-snapshots`, { cwd: MAIN }), "allow", "cd then make");
  assert.equal(
    answer(`timeout 600 make ds-snapshots > /tmp/hook-holes-3151/ds.log 2>&1`),
    "allow",
    "timeout and log",
  );
  assert.equal(
    answer(`nice make -C ${WT} ds-snapshots`, { cwd: MAIN }),
    "allow",
    "nice and make -C",
  );
  assert.equal(answer(`make heavy RUN="make ds-snapshots"`), "allow", "RUN in the worktree");
});

test("US-QG-07, issue 3151: make ds-snapshots in the main checkout and any other writer keep the question (owner point 1, harmful twins)", () => {
  assert.equal(answer(`make ds-snapshots`, { cwd: MAIN }), "ask", "direct, in the main checkout");
  assert.equal(answer(`make -C ${MAIN} ds-snapshots`), "ask", "make -C main checkout");
  assert.equal(
    answer(`make heavy RUN="make ds-snapshots"`, { cwd: MAIN }),
    "ask",
    "RUN in the main checkout",
  );
  assert.equal(answer(`make ds-snapshots format`), "ask", "with format in the same make");
  assert.equal(
    answer(`make -C ${WT} ds-snapshots format`, { cwd: MAIN }),
    "ask",
    "worktree with format",
  );
  assert.equal(
    answer(`make -C ${WT} format`, { cwd: MAIN }),
    "ask",
    "format alone keeps the question",
  );
  assert.equal(
    answer(`cd ${WT} ; make ds-snapshots`, { cwd: MAIN }),
    "ask",
    "cd joined by ; keeps the question",
  );
  assert.equal(
    answer(`cd ${MAIN} && make ds-snapshots`, { cwd: WT }),
    "ask",
    "cd into the main checkout",
  );
  assert.equal(
    answer(`cd ${WT} && make ds-snapshots; make ds-snapshots`, { cwd: MAIN }),
    "ask",
    "a second make in the main checkout",
  );
});

test("US-QG-07, issue 3151: a subagent is refused for make ds-snapshots in every spelling, RUN included (owner point 1)", () => {
  assert.equal(answer(`make ds-snapshots`, { subagent: true }), "deny", "direct");
  assert.equal(
    answer(`make -C ${WT} ds-snapshots`, { subagent: true }),
    "deny",
    "make -C worktree",
  );
  assert.equal(
    answer(`make -C ${MAIN} ds-snapshots`, { subagent: true }),
    "deny",
    "make -C main checkout",
  );
  assert.equal(answer(`make heavy RUN="make ds-snapshots"`, { subagent: true }), "deny", "RUN");
  assert.equal(
    answer(`make -C ${WT} heavy RUN="make ds-snapshots"`, { subagent: true }),
    "deny",
    "RUN with make -C",
  );
});

// A Node or Python script that the command writes and runs (owner point 2): its text is judged as inline code.
const SCRIPT = "/tmp/hook-holes-3151/h.mjs";
const PYSCRIPT = "/tmp/hook-holes-3151/h.py";
const writeAndRun = (text, runner = `node ${SCRIPT}`, file = SCRIPT) =>
  `cat > ${file} <<'EOF'\n${text}\nEOF\n${runner}`;
const GATE_TEXT = `require('fs').writeFileSync('/repo/Makefile','x')`;

test("US-QG-07, issue 3151: a harmless Node script written and run in one command passes in the main session (owner point 2)", () => {
  assert.equal(answer(writeAndRun("console.log(1)")), "allow", "harmless heredoc, node");
  assert.equal(
    answer(`sed 's/a/b/' /tmp/hook-holes-3151/a.mjs > ${SCRIPT}; node ${SCRIPT}`),
    "allow",
    "unknown text, main session",
  );
});

test("US-QG-07, issue 3151: a Node script whose written text is a gate write is refused as its inline twin is (owner point 2, harmful twins)", () => {
  assert.equal(answer(writeAndRun(GATE_TEXT)), "deny", "gate text in a heredoc");
  assert.equal(answer(`node -e "${GATE_TEXT}"`), "deny", "inline twin");
});

test("US-QG-07, issue 3151: a Python script written and run in one command follows the inline twin (owner point 2, harmful twins)", () => {
  const pyText = `open('/repo/Makefile','w').write('x')`;
  assert.equal(
    answer(writeAndRun(pyText, `python3 ${PYSCRIPT}`, PYSCRIPT)),
    "deny",
    "gate text in a heredoc",
  );
  assert.equal(answer(`python3 -c "${pyText}"`), "deny", "inline twin");
  assert.equal(
    answer(writeAndRun("print(1)", `python3 ${PYSCRIPT}`, PYSCRIPT)),
    "allow",
    "harmless heredoc",
  );
});

test("US-QG-07, issue 3151: a written Node script inside a checkout, or named again, asks the main session (owner point 2)", () => {
  assert.equal(
    answer(writeAndRun("console.log(1)", `node ${WT}/app/x.mjs`, `${WT}/app/x.mjs`)),
    "ask",
    "inside a checkout",
  );
  assert.equal(
    answer(`${writeAndRun("console.log(1)")}; cat ${SCRIPT}`),
    "ask",
    "named a third time",
  );
});

test("US-QG-07, issue 3151: a subagent keeps the refusal for a written Node script of unknown text, and the inline check for known text (owner point 2)", () => {
  assert.equal(
    answer(`sed 's/a/b/' /tmp/hook-holes-3151/a.mjs > ${SCRIPT}; node ${SCRIPT}`, {
      subagent: true,
    }),
    "deny",
    "unknown text",
  );
  assert.equal(answer(writeAndRun(GATE_TEXT), { subagent: true }), "deny", "gate text");
  assert.equal(
    answer(writeAndRun("console.log(1)"), { subagent: true }),
    "allow",
    "harmless text, read by the hook",
  );
});

test("US-QG-07, issue 3151: a shell that runs a written .mjs keeps today's answer, and node flags that load a file keep it too (owner point 2)", () => {
  assert.equal(
    answer(writeAndRun("console.log(1)", `bash ${SCRIPT}`)),
    "ask",
    "bash runs a written .mjs",
  );
  assert.equal(
    answer(writeAndRun("console.log(1)", `node --import ${SCRIPT} /tmp/hook-holes-3151/other.js`)),
    "ask",
    "node --import",
  );
  assert.equal(
    answer(writeAndRun("console.log(1)", `node -r ${SCRIPT} /tmp/hook-holes-3151/other.js`)),
    "ask",
    "node -r",
  );
});

// The hook entry as Claude Code runs it: the request on stdin, the answer on stdout, in a fixture repository.
const HOOK = fileURLToPath(new URL("./run.mjs", import.meta.url));
const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
    cwd,
    stdio: "ignore",
  });
// Round 6 (test fixture): every folder of this file, the work folder and its bare origin, is removed when the file's run ends.
const made = [];
process.on("exit", () => {
  for (const folder of made) fs.rmSync(folder, { recursive: true, force: true });
});
function fixtureRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hook-holes-3151-"));
  made.push(dir);
  git(dir, "init", "-q");
  fs.mkdirSync(path.join(dir, "app"));
  fs.writeFileSync(path.join(dir, "app/README.md"), "# app\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "dev");
  // A real origin, as in a clone. origin/dev is fetched from it. The hook refuses the first command once with the address of origin and
  // records it by itself (issue 3429, review 5); no record is written by the test.
  const origin = `${dir}-origin.git`;
  made.push(origin);
  git(dir, "init", "-q", "--bare", origin);
  git(dir, "remote", "add", "origin", origin);
  git(dir, "push", "-q", "origin", "HEAD:refs/heads/dev");
  git(dir, "fetch", "-q", "origin");
  assert.equal(guardBash(dir, "echo one"), "deny", "the first check shows the address of origin");
  return dir;
}
// The permission decision that run.mjs guard-bash gives to one Bash command, or "none" when it asks nothing.
function guardBash(dir, command) {
  const result = spawnSync(process.execPath, [HOOK, "guard-bash"], {
    input: JSON.stringify({ cwd: dir, tool_name: "Bash", tool_input: { command } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout === ""
    ? "none"
    : (JSON.parse(result.stdout).hookSpecificOutput?.permissionDecision ?? "none");
}

test("US-QG-07, issue 3151: the hook entry answers six Bash requests as the rules say: pass, ask, deny, RUN, written script, unknown name", () => {
  const dir = fixtureRepo();
  const script = `${dir}/app/h1.sh`;
  assert.equal(guardBash(dir, `make heavy RUN="pnpm run test:tools"`), "none", "pass");
  assert.equal(
    guardBash(dir, `cat > ${dir}/app/h6.sh <<'EOF'\necho $HOME\nEOF\nbash ${dir}/app/h6.sh`),
    "ask",
    "ask",
  );
  assert.equal(guardBash(dir, `make heavy RUN="git push origin dev"`), "deny", "deny");
  assert.equal(
    guardBash(dir, `cat > ${script} <<'EOF'\necho hi\nEOF\nbash ${script}`),
    "none",
    "written script",
  );
  assert.equal(
    guardBash(dir, `timeout 600 make heavy RUN="git push origin dev"`),
    "deny",
    "RUN behind a wrapper",
  );
  assert.equal(guardBash(dir, `node $B/x.mjs ${script}`), "ask", "unknown name");
});

// Review 1 of pull request 3262: each case below passed or asked less than the guard on dev did.
const NODIR = "/tmp/hook-holes-3151/nodir";
const quote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

test("US-QG-07, issue 3151: an option of env never hides the command behind it (review 1, env -uNAME, -C)", () => {
  for (const command of [
    "env -uPUBLIC sed -i s/a/b/ Makefile",
    "env -u PUBLIC sed -i s/a/b/ Makefile",
    "env -iu PUBLIC sed -i s/a/b/ Makefile",
    "env --unset=PUBLIC sed -i s/a/b/ Makefile",
    `env -iS "sed -i s/a/b/ Makefile"`,
    "env -C .claude/hooks sed -i s/a/b/ rules.mjs",
    "env --chdir=.claude/hooks sed -i s/a/b/ rules.mjs",
  ])
    assert.equal(answer(command, { cwd: MAIN }), "deny", command);
  assert.equal(answer("env -uPUBLIC sed -i s/a/b/ notes.txt", { cwd: MAIN }), "allow");
  assert.equal(answer("env -C app sed -i s/a/b/ notes.txt", { cwd: MAIN }), "allow");
});

test("US-QG-07, issue 3151: an assignment with a variable in front of a command never hides it (review 1, T=$PWD)", () => {
  for (const command of [
    `T=$PWD make heavy RUN="git push --force"`,
    `T=$PWD make heavy RUN="git reset --hard"`,
    "T=$PWD git push --force",
    "T=$PWD sed -i s/a/b/ Makefile",
  ])
    assert.equal(answer(command, { cwd: MAIN }), "deny", command);
  assert.equal(answer(`T=$PWD make heavy RUN="pnpm run test:tools"`), "allow");
});

test("US-QG-07, issue 3151: a copy or a move that fills the folder of a written script makes its text unknown (review 1)", () => {
  const sh = `echo 'echo hi' > ${NODIR}/x.sh`;
  for (const command of [
    `${sh}; cp -r /tmp/src/. ${NODIR}; bash ${NODIR}/x.sh`,
    `${sh}; cp /tmp/evil ${NODIR}/x.s?; bash ${NODIR}/x.sh`,
    `${sh}; mv /tmp/src/* ${NODIR}/; bash ${NODIR}/x.sh`,
    `${sh}; mv -t ${NODIR} /tmp/src/a; bash ${NODIR}/x.sh`,
    `echo 'let a = 1' > ${NODIR}/x.mjs; cp -r /tmp/src/. ${NODIR}; node ${NODIR}/x.mjs`,
  ])
    assert.equal(answer(command), "ask", command);
  assert.equal(answer(`${sh}; bash ${NODIR}/x.sh`), "allow");
});

test("US-QG-07, issue 3151: nested make commands are judged in time, and too many RUN texts are refused (review 1)", () => {
  let nested = "git push --force";
  for (let level = 0; level < 4; level++) nested = `${"make;".repeat(40)}RUN=${quote(nested)} make`;
  const start = Date.now();
  assert.equal(answer(nested), "deny", "the push below four levels");
  const shared = `export RUN=${quote(`${"make;".repeat(40)}make heavy RUN='echo hi'`)}; ${"make;".repeat(400)}`;
  assert.equal(answer(shared), "allow", "one RUN text for 400 makes is judged once");
  const many = Array.from({ length: 300 }, (_, i) => `make heavy RUN='echo ${i}'`).join("; ");
  assert.equal(answer(many), "deny", "300 different RUN texts");
  const names = Array.from({ length: 400 }, (_, i) => `N${i}=x; echo $N${i}`).join("; ");
  assert.equal(answer(`${names}; echo y > \${N1}Makefile`), "ask", "400 names stay unresolved");
  // The hook may run for 20 s; before the fix the first command alone took longer than 30 s.
  assert.ok(Date.now() - start < 10_000, `${Date.now() - start} ms`);
});

test("US-QG-07, issue 3151: after -- every word of prettier is a file (review 1)", () => {
  const command = "npx prettier --write -- --config .claude/settings.json";
  assert.equal(answer(command, { cwd: MAIN }), "deny");
  assert.equal(answer("npx prettier --write --config .prettierrc.json app/a.ts"), "allow");
});

test("US-QG-07, issue 3151: a script name is judged in every folder the shell may be in (review 1, cd between write and run)", () => {
  const readScript = (p) => (p === `${MAIN}/app/x.sh` ? "sed -i s/a/b/ /repo/Makefile" : undefined);
  const command = `echo 'echo hi' > x.sh; cd ${MAIN}/app; bash x.sh`;
  assert.equal(answer(command, { cwd: "/tmp/hook-holes-3151", readScript }), "deny");
});

test("US-QG-07, issue 3151: a script behind an unreadable first word of a shell is judged too (review 1)", () => {
  const readScript = (p) => (p === "/tmp/evil.sh" ? "sed -i s/a/b/ /repo/Makefile" : undefined);
  assert.equal(answer("X=$(cat f); bash $X /tmp/evil.sh", { readScript }), "deny");
});

test("US-QG-07, issue 3151: only a real assignment gives a name its value (review 1, quoted names and unreadable arithmetic)", () => {
  for (const command of [
    `'S=/tmp/x'; echo y > \${S}Makefile`,
    `\\S=/tmp/x; echo y > \${S}Makefile`,
    `S"="/tmp/x; echo y > \${S}Makefile`,
    `false && : $(('$(')); T=Make; echo y > \${T}file`,
  ])
    assert.equal(answer(command, { cwd: MAIN }), "ask", command);
  assert.equal(answer(`S=/tmp/x; echo y > \${S}Makefile`, { cwd: MAIN }), "allow");
  assert.equal(answer(`T=/repo/Make; echo y > \${T}file`, { cwd: MAIN }), "deny");
});

test("US-QG-07, issue 3151: a heredoc body cut at an indented end word is no known text (review 1)", () => {
  const body = `/*\n  EOT\n*/\nimport fs from "node:fs"; fs.writeFileSync("Makefile", "x")`;
  const command = `cat > ${WT}/app/x.sh <<'EOT'\n${body}\nEOT\nbash ${WT}/app/x.sh`;
  assert.equal(answer(command), "ask");
});

test("US-QG-07, issue 3151: git reset --hard in the main checkout is refused in every form of a make RUN (review 1)", () => {
  for (const command of [
    `make heavy RUN="git reset --hard"`,
    `gmake heavy RUN="git reset --hard"`,
    `timeout 5 make heavy RUN="git reset --hard"`,
    `export RUN="git reset --hard"; make heavy`,
    `RUN="git reset --hard"; make heavy`,
  ]) {
    assert.equal(answer(command, { cwd: MAIN }), "deny", command);
    // In a worktree the RUN gets the answer of the plain command.
    assert.equal(
      answer(command, { cwd: WT }),
      answer("git reset --hard"),
      `${command} in a worktree`,
    );
  }
  assert.equal(answer(`export RUN="make heavy"; make heavy`, { cwd: MAIN }), "allow", "ends");
});

test("US-QG-07, issue 3151: the hook entry knows the checkout for make ds-snapshots and a written script (review 1)", () => {
  const dir = fixtureRepo();
  const linked = path.join(dir, ".worktrees/w");
  git(dir, "worktree", "add", "-q", "-b", "w", linked);
  assert.equal(guardBash(linked, "make ds-snapshots"), "none", "in a worktree");
  assert.equal(guardBash(dir, "make ds-snapshots"), "ask", "in the main checkout");
  const script = `${NODIR}/x.mjs`;
  const command = `cat > ${script} <<'EOF'\nconsole.log(\`\${1}\`)\nEOF\nnode ${script}`;
  assert.equal(guardBash(linked, command), "none", "a Node script outside the checkouts");
});

test("US-QG-07, issue 2354: a secret file that a wrapper reads or writes itself is refused (issue 3151, review 2)", () => {
  for (const command of [
    "xargs -a .env echo",
    "xargs -a.env echo",
    "xargs --arg-file .env cat",
    "xargs --arg-file=.env cat",
    "xargs -a app/.env.local -n1 echo",
    "flock .env ls",
    "strace -o .env ls",
    "script .env",
  ])
    assert.equal(answer(command), "deny", command);
  assert.equal(answer("xargs -a /tmp/list.txt -n1 echo"), "allow");
  assert.equal(answer("flock /tmp/x.lock ls"), "allow");
});

test("US-QG-07, issue 3151: a written script is judged in the folder it runs in (review 2)", () => {
  const write = "echo 'git reset --hard' > /tmp/x9.sh";
  assert.equal(answer(`${write}; cd ${MAIN}; bash /tmp/x9.sh`), "deny", "in the main checkout");
  assert.equal(answer(`${write}; cd $D; bash /tmp/x9.sh`), "deny", "in an unknown folder");
  assert.equal(answer(`${write}; bash /tmp/x9.sh`), answer("git reset --hard"), "in a worktree");
  assert.equal(answer(`echo 'echo hi' > /tmp/x9.sh; cd ${MAIN}; bash /tmp/x9.sh`), "allow");
});

test("US-QG-07, issue 3151: a relative script that runs in an unknown folder asks, though the command writes that name (review 2)", () => {
  for (const folder of ["$D", "-", "~/x", '"$(pwd)/sub"'])
    assert.equal(answer(`echo 'echo hi' > x9.sh; cd ${folder}; bash x9.sh`), "ask", folder);
  assert.equal(answer("echo 'echo hi' > x9.sh; bash x9.sh"), "allow");
  const harmful = "echo 'sed -i s/a/b/ /repo/Makefile' > x9.sh; cd $D; bash x9.sh";
  assert.equal(answer(harmful), "deny", "the known folder still refuses");
});

test("US-QG-07, issue 3151: a write that may not happen does not hide the script on disk (review 2)", () => {
  const disk = (text) => ({ readScript: (p) => (p === "/tmp/old.sh" ? text : undefined) });
  for (const command of [
    "false && echo 'echo hi' > /tmp/old.sh; bash /tmp/old.sh",
    "mkdir /tmp && echo 'echo hi' > /tmp/old.sh; bash /tmp/old.sh",
    "echo 'echo hi' > /tmp/old.sh & bash /tmp/old.sh",
    "if false\nthen\ncat > /tmp/old.sh <<'EOF'\necho hi\nEOF\nfi\nbash /tmp/old.sh",
  ]) {
    assert.equal(answer(command, disk("git stash")), "ask", command);
    assert.equal(answer(command, disk("sed -i s/a/b/ /repo/Makefile")), "deny", command);
    assert.equal(answer(command, disk("echo old")), "allow", command);
  }
  for (const command of [
    `bash -c "false && echo 'echo hi' > /tmp/old.sh; bash /tmp/old.sh"`,
    `make heavy RUN="false && echo 'echo hi' > /tmp/old.sh; bash /tmp/old.sh"`,
    "true || echo 'echo hi' > /tmp/old.sh && bash /tmp/old.sh",
  ])
    assert.notEqual(answer(command, disk("git stash")), "allow", command);
  // The write lands in another folder, or the text is given to `env -S`, which opens no redirection.
  for (const command of [
    "cd /tmp && cd sub && echo 'echo hi' > old.sh && cd .. && bash old.sh",
    "cd /tmp; cd sub; echo 'echo hi' > old.sh; cd ..; bash old.sh",
    "cd /tmp && cd /var && echo 'echo hi' > old.sh && bash /tmp/old.sh",
    `env -S "echo 'echo hi' > /tmp/old.sh"; bash /tmp/old.sh`,
  ]) {
    assert.notEqual(answer(command, disk("git stash")), "allow", command);
    assert.equal(answer(command, disk("sed -i s/a/b/ /repo/Makefile")), "deny", command);
    assert.notEqual(answer(command, disk(null)), "allow", `${command} (unreadable)`);
  }
  // `>>` keeps the old text.
  const append = "echo 'echo hi' >> /tmp/old.sh; bash /tmp/old.sh";
  assert.equal(answer(append, disk("sed -i s/a/b/ /repo/Makefile")), "deny", append);
  assert.equal(answer(append, disk("echo hi")), "ask", append);
  // A write that certainly happens replaces the old text.
  for (const command of [
    "echo 'echo hi' > /tmp/old.sh; bash /tmp/old.sh",
    "cd /tmp && echo 'echo hi' > /tmp/old.sh && bash /tmp/old.sh 2>&1",
  ])
    assert.equal(answer(command, disk("git stash")), "allow", command);
});

test("US-QG-07, issue 3151: a long chain of relative cds is answered in time (review 2)", () => {
  const chain = Array.from({ length: 40 }, (_, i) => `cd d${i}; make heavy RUN="x${i}"`).join("; ");
  const start = Date.now();
  assert.equal(answer(chain), "allow");
  const fromMain = answer(`${chain}; echo y > Makefile`, { cwd: MAIN });
  assert.equal(fromMain, "deny", "the known folders stay known");
  assert.equal(answer(`${chain}; cd /repo; echo y > Makefile`), "deny", "an absolute folder");
  assert.equal(answer(`${chain}; echo y > Make$X`), "ask");
  assert.equal(answer(`${chain}; git reset --hard`), "deny", "an unknown folder");
  // Without the limit the folders double with every cd, and the check outlasts the time of the hook.
  assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
});

test("US-QG-07, issue 3151: a heredoc body neither hides a make RUN nor counts as one (review 2)", () => {
  const push = 'make heavy RUN="git push --force"';
  assert.equal(answer(`${push}; cat <<EOT\ndon't\nEOT`), "deny", "an apostrophe in a body");
  assert.equal(answer(`bash <<'EOT'\n${push}\nEOT`), "deny", "a body that a shell runs");
  assert.equal(answer(`cat > /tmp/n.md <<'EOT'\n${push}\nEOT`), "allow", "a note");
  assert.equal(answer(`exec -a x ${push}`), "deny", "exec -a");
  assert.equal(answer(`timeout --signal KILL 5 ${push}`), "deny", "timeout --signal");
});
