// Tests for a script that a command writes and then runs in the same command (US-QG-07, issue 3151, false alarm b): a script an
// earlier part of the command writes passes when it is an interpreter's script outside every checkout, and a shell's script
// passes only when its text is literal and the command names it exactly twice. Pure: the places and the gate files are fixed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashGateWrite } from "./bash-writes.mjs";

const MAIN = "/repo";
const WT = "/repo/.worktrees/x";
const CWD = "/tmp/s"; // outside every checkout
const isGate = (p) =>
  (p.startsWith("/repo/.claude/") && !p.endsWith(".test.mjs")) || p === "/repo/Makefile";
// Stands in for the rules of judgeCommand on a text a shell runs: a push is refused, everything else is allowed.
const rulesOfText = (text) => (/git push/.test(text) ? { decision: "deny", reason: "push" } : null);
// Every script file is missing (a script that the command writes does not exist yet when the hook reads it).
// `disk` maps the absolute paths of the files that exist before the command to their text (issue 3151: an old script on disk).
const verdict = (
  command,
  {
    cwd = CWD,
    subagent = false,
    checkouts = [MAIN, WT],
    judgeWritten = rulesOfText,
    disk = {},
  } = {},
) =>
  bashGateWrite(command, cwd, isGate, {
    subagent,
    ...(checkouts === null ? {} : { checkouts }),
    ...(judgeWritten === null ? {} : { judgeWritten }),
    readScript: (p) => disk[p],
  });
const decision = (command, options) => verdict(command, options)?.decision ?? null;

test("US-QG-07, issue 3151: a node script that an earlier heredoc writes outside the checkouts passes, from the main session and a subagent", () => {
  const command =
    "cat > /tmp/s/one.mjs <<'EOF'\nconsole.log(1)\nEOF\nnode /tmp/s/one.mjs 2>&1 | tail -2";
  assert.equal(verdict(command), null);
  assert.equal(verdict(command, { subagent: true }), null);
});

test("US-QG-07, issue 3151: the sed and node line of the owner's prompt passes in the main session; a subagent is refused as today (owner point 2)", () => {
  const command =
    "sed 's/3263/1855/g' /tmp/s/one-3263.mts > /tmp/s/one-1855.mts; node /tmp/s/one-1855.mts 2>&1 | tail -2";
  assert.equal(verdict(command), null);
  assert.equal(verdict(command, { subagent: true })?.decision, "deny");
});

test("US-QG-07, issue 3151: an echo, a cp and a tee that write the interpreter's script outside the checkouts pass", () => {
  assert.equal(verdict("echo 'console.log(2)' > /tmp/s/two.mjs; node /tmp/s/two.mjs"), null);
  assert.equal(verdict("cp /tmp/s/a.mjs /tmp/s/b.mjs; node /tmp/s/b.mjs"), null);
  assert.equal(verdict("echo x | tee /tmp/s/c.mjs >/dev/null; node /tmp/s/c.mjs"), null);
});

test("US-QG-07, issue 3151: a node script written into a checkout still asks, and a subagent is refused", () => {
  const command = "cat > /repo/app/x.mjs <<'EOF'\nconsole.log(1)\nEOF\nnode /repo/app/x.mjs";
  assert.equal(decision(command), "ask");
  assert.equal(decision(command, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: a node script written into a gate file folder is denied", () => {
  const command =
    "cat > /repo/.claude/x.mjs <<'EOF'\nconsole.log(1)\nEOF\nnode /repo/.claude/x.mjs";
  assert.equal(decision(command), "deny");
});

test("US-QG-07, issue 3151: a script whose path holds a variable still asks", () => {
  const command = "cat > $D/x.mjs <<'EOF'\nconsole.log(1)\nEOF\nnode $D/x.mjs";
  assert.equal(decision(command), "ask");
  assert.equal(decision(command, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: a missing script that the command does not write still asks", () => {
  assert.equal(decision("node /tmp/s/never.mjs"), "ask");
  assert.equal(decision("node /tmp/s/never.mjs", { subagent: true }), "deny");
  assert.equal(decision("echo x > /tmp/s/other.mjs; node /tmp/s/never.mjs"), "ask");
});

test("US-QG-07, issue 3151: without the checkouts of the repository the interpreter's script asks (fail closed)", () => {
  const command = "cat > /tmp/s/one.mjs <<'EOF'\nconsole.log(1)\nEOF\nnode /tmp/s/one.mjs";
  assert.equal(decision(command, { checkouts: null }), "ask");
});

test("US-QG-07, issue 3151: a shell script that a heredoc writes with literal text is judged as its commands: a gate write is denied", () => {
  const command =
    "cat > /tmp/s/x.sh <<'EOF'\necho x > /repo/.claude/settings.json\nEOF\nbash /tmp/s/x.sh";
  assert.equal(decision(command), "deny");
  assert.equal(decision(command, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: a shell script with literal text that writes nothing gate passes", () => {
  assert.equal(verdict("cat > /tmp/s/ok.sh <<'EOF'\necho hello\nEOF\nbash /tmp/s/ok.sh"), null);
  assert.equal(verdict("echo 'echo hello' > /tmp/s/ok2.sh; sh /tmp/s/ok2.sh"), null);
});

test("US-QG-07, issue 3151: a shell script whose heredoc body expands (a dollar sign) still asks", () => {
  const command = "cat > /tmp/s/d.sh <<EOF\necho $HOME\nEOF\nbash /tmp/s/d.sh";
  assert.equal(decision(command), "ask");
  assert.equal(decision(command, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: an echo that writes a gate file through a shell script is denied", () => {
  assert.equal(
    decision("echo 'echo x > /repo/.claude/settings.json' > /tmp/s/e.sh; sh /tmp/s/e.sh"),
    "deny",
  );
});

test("US-QG-07, issue 3151: a shell script that an echo writes with a command the rules refuse is denied, from the main session and a subagent", () => {
  const command = "echo 'git push origin dev' > /tmp/s/p.sh; sh /tmp/s/p.sh";
  assert.equal(decision(command), "deny");
  assert.equal(decision(command, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: a shell script written with text the rules allow passes, only when the rules are wired in", () => {
  const command = "echo 'echo hello' > /tmp/s/ok3.sh; sh /tmp/s/ok3.sh";
  assert.equal(verdict(command), null);
  assert.equal(verdict(command, { subagent: true }), null);
  // Without the callback the text cannot be judged as commands, so the shell's script asks (fail closed).
  assert.equal(decision(command, { judgeWritten: null }), "ask");
});

test("US-QG-07, issue 3151: a shell heredoc script that the rules refuse is denied", () => {
  const command = "cat > /tmp/s/q.sh <<'EOF'\ngit push origin dev\nEOF\nbash /tmp/s/q.sh";
  assert.equal(decision(command), "deny");
  assert.equal(decision(command, { subagent: true }), "deny");
});

test("US-QG-07, issue 3151: a shell script that is named a third time, or written twice, asks: another part may edit it", () => {
  assert.equal(
    decision(
      "cat > /tmp/s/f.sh <<'EOF'\necho ok\nEOF\nsed -i 's/ok/x/' /tmp/s/f.sh; bash /tmp/s/f.sh",
    ),
    "ask",
  );
  assert.equal(decision("echo a > /tmp/s/g.sh; echo b >> /tmp/s/g.sh; bash /tmp/s/g.sh"), "ask");
});

// Overwrites (issue 3151, round 2): a shell's script that the command writes is judged by the text the command writes, never by
// the old file on disk. A write the hook cannot read (an append, a copy, a move, tee, sed -i, a download, a second name) asks.
const OLD = "/tmp/s/old.sh";
const onDisk = (text) => ({ disk: { [OLD]: text } });

test("US-QG-07, issue 3151: an echo that overwrites an existing shell script with a push is denied, whatever the old text on disk says", () => {
  const command = `echo 'git push origin dev' > ${OLD}; bash ${OLD}`;
  assert.equal(decision(command, onDisk("echo ok")), "deny");
  assert.equal(decision(command, { ...onDisk("echo ok"), subagent: true }), "deny");
});

test("US-QG-07, issue 3151: an echo that overwrites an existing shell script with a harmless text passes, even when the old file held a gate write", () => {
  const command = `echo 'echo ok' > ${OLD}; bash ${OLD}`;
  assert.equal(verdict(command, onDisk("cp /tmp/x /repo/Makefile")), null);
  assert.equal(verdict(command, { ...onDisk("echo ok"), subagent: true }), null);
});

test("US-QG-07, issue 3151: an existing shell script that the command does not write is judged by its disk text, as before", () => {
  assert.equal(decision(`bash ${OLD}`, onDisk("cp /tmp/x /repo/Makefile")), "deny");
  assert.equal(verdict(`bash ${OLD}`, onDisk("echo ok")), null);
});

test("US-QG-07, issue 3151: an existing shell script that a command appends to, copies, moves, tees, edits or downloads over asks", () => {
  const writes = [
    `echo 'echo ok' >> ${OLD}`,
    `cp /tmp/x ${OLD}`,
    `mv /tmp/x ${OLD}`,
    `echo 'echo ok' | tee ${OLD} >/dev/null`,
    `sed -i 's/ok/push/' ${OLD}`,
    `curl -o ${OLD} https://example.org/x.sh`,
    `dd of=${OLD} if=/tmp/x`,
  ];
  for (const write of writes)
    assert.equal(decision(`${write}; bash ${OLD}`, onDisk("echo ok")), "ask", write);
});

test("US-QG-07, issue 3151: an existing shell script that is written twice, through a second name, or by python or awk asks", () => {
  const cases = [
    `echo 'echo ok' > ${OLD}; echo 'echo two' > ${OLD}; bash ${OLD}`,
    `ln -sf ${OLD} /tmp/s/link.sh; echo 'echo ok' > /tmp/s/link.sh; bash ${OLD}`,
    `python3 -c "open('${OLD}','w').write('git push origin dev')"; bash ${OLD}`,
    `awk 'BEGIN { print "echo ok" > "${OLD}" }'; bash ${OLD}`,
  ];
  for (const command of cases) assert.equal(decision(command, onDisk("echo ok")), "ask", command);
});

test("US-QG-07, issue 3151: a file that source or a dot runs is judged as a shell's script: a gate write is denied, a missing file asks", () => {
  assert.equal(
    decision("echo 'cp /tmp/x /repo/Makefile' > /tmp/s/src.sh; source /tmp/s/src.sh"),
    "deny",
  );
  assert.equal(
    decision("echo 'cp /tmp/x /repo/Makefile' > /tmp/s/src.sh; . /tmp/s/src.sh", {
      subagent: true,
    }),
    "deny",
  );
  assert.equal(
    decision("source /tmp/s/old-src.sh", {
      disk: { "/tmp/s/old-src.sh": "cp /tmp/x /repo/Makefile" },
    }),
    "deny",
  );
  assert.equal(decision("source /tmp/s/never.sh"), "ask");
  assert.equal(verdict("echo 'echo ok' > /tmp/s/src2.sh; . /tmp/s/src2.sh"), null);
});
