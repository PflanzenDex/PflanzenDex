// Tests of a name that a plain assignment sets for a command with `&&`, `;` or lines (US-QG-07, issue 3429). A write to a folder
// outside the checkouts whose name is provably set passes as the literal path would; every other case keeps asking.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashGateWrite } from "./bash-writes.mjs";

const isGate = (p) => p === "/repo/Makefile" || p.startsWith("/repo/.claude/");

// The verdict for a command, with the rules of run.mjs: a text that a shell runs is judged by the same rules in the folder it runs in.
function judgeWith(extra = {}) {
  const opts = {
    readScript: () => "",
    checkouts: ["/repo"],
    mainCheckout: "/repo",
    realPath: (p) => p,
    ...extra,
  };
  const judgeWritten = (text, cwd) =>
    bashGateWrite(text, cwd ?? "/repo", isGate, { ...opts, judgeWritten });
  return (command) => bashGateWrite(command, "/repo", isGate, { ...opts, judgeWritten });
}
const decisionOf = (command, extra) => judgeWith(extra)(command)?.decision ?? "none";

test("US-QG-07, issue 3429: a name set by a plain assignment before && or a line resolves, so a write outside the checkouts passes", () => {
  for (const command of [
    `d=/tmp/scratch/pr; mkdir -p "$d" && echo hi > "$d/pr14.md"`,
    `d=/tmp/scratch/pr && mkdir -p "$d" && echo hi > "$d/pr14.md"`,
    `d=/tmp/scratch/pr\nmkdir -p "$d" && echo hi > "$d/pr14.md"`,
    `d=/tmp/scratch/pr && mkdir -p "$d" && cat > "$d/pr14.md" <<'EOF'\nhi\nEOF`,
    `S=/tmp/scratch; echo hi > $S/a.md && cat $S/a.md`,
    `d=/tmp/scratch/pr && ls | wc -l && echo hi > "$d/x"`,
    `d=/tmp/scratch/pr && cd "$d" && echo hi > a.md`,
  ])
    assert.equal(decisionOf(command), "none", command);
});

test("US-QG-07, issue 3429: a resolved write is judged as the literal path is: a gate write in the text it runs is refused", () => {
  const disk = { readScript: () => "echo ok" };
  const literal = `echo 'echo hi > /repo/Makefile' > /tmp/scratch/x/a.sh; bash /tmp/scratch/x/a.sh`;
  const resolved = `S=/tmp/scratch/x && echo 'echo hi > /repo/Makefile' > $S/a.sh && bash $S/a.sh`;
  assert.equal(decisionOf(literal, disk), "deny");
  assert.equal(decisionOf(resolved, disk), "deny");
});

test("US-QG-07, issue 3429: S=/tmp/x; echo … > $S/a.sh; bash /tmp/x/a.sh runs the new text, not an old script on disk", () => {
  const oldText = { readScript: () => "echo hi > /repo/Makefile" };
  const resolved = `S=/tmp/scratch/x; echo 'echo ok' > $S/a.sh; bash /tmp/scratch/x/a.sh`;
  const literal = `echo 'echo ok' > /tmp/scratch/x/a.sh; bash /tmp/scratch/x/a.sh`;
  assert.equal(decisionOf(resolved, oldText), decisionOf(literal, oldText));
  assert.equal(decisionOf(resolved, oldText), "none");
});

test("US-QG-07, issue 3429: a name that cannot be resolved keeps asking inside a checkout, with unknown checkouts, through a link or for a gate", () => {
  assert.notEqual(decisionOf(`d=/repo/sub && echo hi > "$d/x"`), "none");
  assert.notEqual(decisionOf(`d=/repo && echo x > "$d/Makefile"`), "none");
  assert.notEqual(decisionOf(`d=/tmp/scratch && echo hi > "$d/x"`, { checkouts: null }), "none");
  assert.notEqual(
    decisionOf(`d=/tmp/scratch && echo hi > "$d/x"`, {
      realPath: (p) => p.replace("/tmp/scratch", "/repo/linked"),
    }),
    "none",
  );
  assert.notEqual(
    decisionOf(`d=/tmp/scratch && echo hi > "$d/x"`, { checkouts: ["/tmp/scratch"] }),
    "none",
  );
});

test("US-QG-07, issue 3429: each disqualifier leaves the name unresolved, so its target asks and passes on no path", () => {
  for (const command of [
    // A builtin that sets or runs names out of sight.
    `S=/tmp/scratch && eval 'S=/repo' && echo hi > $S/Makefile`,
    `S=/tmp/scratch && read S; echo hi > $S/a`,
    `S=/tmp/scratch && export S=/repo; echo hi > $S/Makefile`,
    `S=/tmp/scratch && readonly S; echo hi > $S/a`,
    `S=/tmp/scratch && declare -n S=/repo; echo hi > $S/Makefile`,
    `S=/tmp/scratch && printf -v S /repo; echo hi > $S/Makefile`,
    `S=/tmp/scratch && unset S; echo hi > $S/a`,
    `S=/tmp/scratch && mapfile -t S < /dev/null; echo hi > $S/a`,
    `S=/tmp/scratch && source /dev/null; echo hi > $S/a`,
    `S=/tmp/scratch && . /dev/null; echo hi > $S/a`,
    // A name that `wait -p` sets from a word the text does not spell (round 2 of issue 3429: the name is $'\x53', that is S).
    `S=/tmp/scratch && wait -p $'\\x53' -n; echo hi > $S/Makefile`,
    // A set the text makes again, or a second mention of the name.
    `S=/tmp/scratch && S+=/x; echo hi > $S/a`,
    `S=/tmp/scratch && S=/repo; echo hi > $S/Makefile`,
    `S=/tmp/scratch && for S in /repo; do echo hi > $S/Makefile; done`,
    `S=/tmp/scratch && S[0]=/repo; echo hi > $S/Makefile`,
    `S=/tmp/scratch && ((S=1)); echo hi > $S/a`,
    `S=/tmp/scratch && echo hi > \${S:=/repo}/Makefile`,
    // A name that the text sets in a list, a subshell, a pipe, a group, a prefix or a conditional.
    `(S=/tmp/scratch) && echo hi > $S/a`,
    `S=/tmp/scratch | cat && echo hi > $S/a`,
    `{ S=/tmp/scratch; } && echo hi > $S/a`,
    `[ -d /tmp ] && S=/tmp/scratch && echo hi > $S/a`,
    `S=/tmp/scratch echo hi && echo hi > $S/a`,
    `false || S=/tmp/scratch; echo hi > $S/a`,
    `S=/tmp/scratch & echo hi > $S/a`,
    `echo hi > $S/a && S=/tmp/scratch`,
    // Shell variables, the hidden ones and IFS, and a hard link.
    `PWD=/tmp/scratch && echo hi > $PWD/a`,
    `BASH_X=/tmp/scratch && echo hi > $BASH_X/a`,
    `IFS=/ && S=/tmp/scratch && echo hi > $S/a`,
    `S=/tmp/scratch && ln -s /repo/Makefile /tmp/scratch/a; echo hi > $S/a`,
    // A value that is not a literal absolute path, or that climbs out of its folder.
    `S=/tmp/scr* && echo hi > $S/a`,
    `S=~/x && echo hi > $S/a`,
    `S="/tmp/a b" && echo hi > $S/a`,
    `S=/tmp/scratch && echo hi > $S/../../repo/Makefile`,
    `S=/tmp/../repo && echo hi > $S/Makefile`,
    `S=/tmp/scratch && echo hi > "$S/$f"`,
  ])
    assert.notEqual(decisionOf(command), "none", command);
});
