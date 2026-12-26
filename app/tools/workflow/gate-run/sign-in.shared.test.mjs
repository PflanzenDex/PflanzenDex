// US-QG-02 (issue 3309): one sign-in per account for all workers. Plain node: the helper is TypeScript, loaded by type stripping.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HELPER = new URL(
  "../../../packages/e2e/support/display/one-screen/sign-in.shared.ts",
  import.meta.url,
).href;
const { openSharedSignIns, sharedSignIn } = await import(HELPER);

function folderOf(t) {
  const folder = mkdtempSync(join(tmpdir(), "sign-in-shared-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

test("US-QG-02 workers that ask at the same time share one sign-in", async (t) => {
  const folder = folderOf(t);
  let count = 0;
  const signIn = async () => {
    count += 1;
    await pause(150);
    return { session: count };
  };
  const states = await Promise.all(
    [1, 2, 3].map(() => sharedSignIn(folder, "test2", 60_000, signIn)),
  );
  assert.equal(count, 1);
  assert.deepEqual(states, [{ session: 1 }, { session: 1 }, { session: 1 }]);
});

test("US-QG-02 a session older than the limit is not handed out, and the age counts from the start of the sign-in", async (t) => {
  const folder = folderOf(t);
  let count = 0;
  const signIn = async () => {
    count += 1;
    await pause(120);
    return count;
  };
  assert.equal(await sharedSignIn(folder, "test2", 100, signIn), 1);
  assert.equal(await sharedSignIn(folder, "test2", 100, signIn), 2);
});

test("US-QG-02 two accounts never share a session", async (t) => {
  const folder = folderOf(t);
  assert.equal(await sharedSignIn(folder, "test", 60_000, async () => "a"), "a");
  assert.equal(await sharedSignIn(folder, "test2", 60_000, async () => "b"), "b");
});

test("US-QG-02 a failed sign-in fails its caller and the next one tries again", async (t) => {
  const folder = folderOf(t);
  const refused = async () => {
    throw new Error("refused");
  };
  await assert.rejects(sharedSignIn(folder, "test2", 60_000, refused), /refused/);
  assert.equal(await sharedSignIn(folder, "test2", 60_000, async () => "ok"), "ok");
});

test("US-QG-02 the lock of a worker that is gone does not hold the others", async (t) => {
  const folder = folderOf(t);
  const gone = spawnSync(process.execPath, ["-e", ""]).pid;
  writeFileSync(join(folder, "test2.lock"), String(gone));
  assert.equal(await sharedSignIn(folder, "test2", 60_000, async () => "ok"), "ok");
});

test("US-QG-02 the folder is made only for the UI gates, private to this user, and removed when the run ends", () => {
  const off = {};
  openSharedSignIns(off);
  assert.deepEqual(off, {});
  const code = `const { openSharedSignIns } = await import(${JSON.stringify(HELPER)});
    openSharedSignIns(); process.stdout.write(process.env.E2E_SIGN_IN_DIR);
    if ((await import("node:fs")).statSync(process.env.E2E_SIGN_IN_DIR).mode & 0o077) process.exitCode = 1;`;
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    env: { ...process.env, E2E_SHARE_SIGN_IN: "1", E2E_SIGN_IN_DIR: "" },
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /pflanzendex-sign-in-/);
  assert.equal(existsSync(run.stdout), false, "removed with the run");
});
