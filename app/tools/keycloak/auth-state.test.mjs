// Tests for the saved start state of the CI Keycloak (US-QG-02, issue 3307), with a recorded docker, so no container is touched.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { readState, saveState, startedFromState, upFromState } from "./auth-state.mjs";

const madeDirs = [];
after(() => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});
const PASSWORD = "SavedPassword1234";

/** A state folder written by saveState with a docker that writes into the given file. */
function saved() {
  const dir = mkdtempSync(join(tmpdir(), "auth-state-"));
  madeDirs.push(dir);
  const calls = [];
  saveState(dir, PASSWORD, (args, stdio) => {
    calls.push(args.join(" "));
    if (stdio) writeFileSync(stdio[1], "tar");
  });
  return { dir, calls };
}

/** Probes with a clock that each pause moves by a second; `up` and `ready` read the seconds since the start. */
function probes(up, ready) {
  let s = 0;
  return {
    isRunning: () => up(s),
    answers: async (password) => password === PASSWORD && ready(s),
    pause: async () => void (s += 1),
    now: () => s * 1000,
  };
}

test("US-QG-02 (issue 3307) the state is saved from a stopped Keycloak and read back with its password", () => {
  const { dir, calls } = saved();
  assert.deepEqual(calls, [
    "stop -t 30 pflanzendex-keycloak",
    "cp -a pflanzendex-keycloak:/opt/keycloak/lib/quarkus -",
    "cp -a pflanzendex-keycloak:/opt/keycloak/data/h2 -",
  ]);
  assert.deepEqual(readState(dir), { dir, password: PASSWORD });
});

test("US-QG-02 (issue 3307) a state with a missing or empty part, or no usable password, is no state", () => {
  assert.equal(readState(undefined), undefined);
  assert.equal(readState("/no/such/folder"), undefined);
  for (const [file, content] of [
    ["quarkus.tar", ""],
    ["h2.tar", ""],
    ["admin-password", "a b\n"],
  ]) {
    const { dir } = saved();
    writeFileSync(join(dir, file), content);
    assert.equal(readState(dir), undefined, file);
  }
});

test("US-QG-02 (issue 3307) Keycloak counts as started when its admin can sign in, not when it ended or stays silent", async () => {
  const always = () => true;
  assert.equal(
    await startedFromState(
      PASSWORD,
      probes(always, (s) => s >= 12),
    ),
    true,
  );
  assert.equal(await startedFromState("AnotherPassword1", probes(always, always)), false);
  assert.equal(
    await startedFromState(
      PASSWORD,
      probes(
        (s) => s < 3,
        () => false,
      ),
    ),
    false,
  );
});

test("US-QG-02 (issue 3307) a state that works needs one start; a failing copy leads to a start without the state", async () => {
  const { dir } = saved();
  const state = readState(dir);
  const steps = [];
  const compose = (args) => steps.push(args.join(" "));
  const works = probes(
    () => true,
    (s) => s >= 5,
  );
  const docker = (args, stdio) => {
    steps.push(args.join(" "));
    if (stdio) assert.equal(readFileSync(stdio[0], "utf8"), "tar");
  };
  assert.equal(await upFromState(state, compose, docker, works), true);
  assert.deepEqual(steps, [
    "create",
    "cp -a - pflanzendex-keycloak:/opt/keycloak/lib",
    "cp -a - pflanzendex-keycloak:/opt/keycloak/data",
    "up -d",
  ]);
  steps.length = 0;
  const broken = (args) => {
    if (args[0] === "cp") throw new Error("unexpected EOF");
    steps.push(args.join(" "));
  };
  assert.equal(await upFromState(state, compose, broken, works), false);
  assert.deepEqual(steps, ["create", "rm -f -v pflanzendex-keycloak", "up -d"]);
});
