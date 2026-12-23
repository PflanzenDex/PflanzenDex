// Tests of the open-for-write modes (US-QG-07, issue 2554, round 3): a script that opens a gate file with r+, w+ or a must be refused,
// and a read mode must pass. Pure: a fixed table of gate files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bashGateWrite } from "./bash-writes.mjs";

const isGate = (p) => p === "/repo/Makefile";
const decisionOf = (command) =>
  bashGateWrite(command, "/repo", isGate, { readScript: () => "" })?.decision ?? "none";

test("US-QG-07, issue 2554, round 3: a script that opens a gate file for r+, w+ or a is refused", () => {
  assert.equal(decisionOf(`python3 -c "open('Makefile','r+').write('x')"`), "deny");
  assert.equal(decisionOf(`python3 -c "open('Makefile','w+').write('x')"`), "deny");
  assert.equal(decisionOf(`python3 -c "open('Makefile','a').write('x')"`), "deny");
  assert.equal(decisionOf(`python3 -c "open('Makefile','ab').write('x')"`), "deny");
});

test("US-QG-07, issue 2554: a module run and an option value are no script file, an unread script file stays unclear", () => {
  const unread = (command) =>
    bashGateWrite(command, "/repo", isGate, {
      readScript: (p) => (p.endsWith("x.ts") ? "" : undefined),
    })?.decision ?? "none";
  assert.equal(unread("python3 -m pytest app/tools"), "none");
  assert.equal(unread("node --import tsx app/tools/x.ts"), "none");
  assert.notEqual(unread("python3 s.py"), "none");
  assert.notEqual(unread("bash scripts/unknown.sh"), "none");
});

test("US-QG-07, issue 2554, round 3: a read of a gate file by a script passes, in r and rb", () => {
  assert.equal(decisionOf(`python3 -c "open('Makefile','r').read()"`), "none");
  assert.equal(decisionOf(`python3 -c "open('Makefile','rb').read()"`), "none");
});

// Issue 3164: `[` and `[[` are judged like `test`, for a subagent too.
const subagentDecisionOf = (command) =>
  bashGateWrite(command, "/repo", isGate, { readScript: () => "", subagent: true })?.decision ??
  "none";

test("US-QG-07, issue 3164: a bracket test with a variable writes nothing and passes", () => {
  for (const command of [
    `[ -f "$t" ]`,
    `[ "$t" = a ]`,
    `[ "$a" -lt "$b" ]`,
    `[[ -f "$t" ]]`,
    `test -f "$t"`,
    `[ -f Makefile ] && cat Makefile`,
    `for f in a b; do if [ -f $f ]; then cat $f; fi; done`,
    `for i in 1 2; do t=$(cat /sys/temp); [ "$t" -lt 430 ] && break; sleep 30; done`,
  ])
    assert.equal(subagentDecisionOf(command), "none", command);
});

test("US-QG-07, issue 3164: a write behind, inside or named like a bracket test is still refused", () => {
  for (const command of [
    `[ -f a ] > Makefile`,
    `[ -f a ] > "$x"`,
    `[ -f a ] && cp b Makefile`,
    `[ -f a ] && cp b "$x"`,
    `[[ -f a ]] && tee "$x"`,
    `[ -n "$(tee Makefile)" ]`,
    `alias [=tee; [ Makefile`,
    `$x "$y"`,
    `$(echo tee)[ "$y"`,
  ])
    assert.equal(subagentDecisionOf(command), "deny", command);
});
