import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GATE_STEPS } from "./gate-steps.mjs";
import { PIN_TESTS, pinTestEnv, runPinTests } from "./pin-tests.mjs";

const APP = fileURLToPath(new URL("../../../../", import.meta.url));

test("US-QG-02 (issue 1765): make gates runs the test that pins the path filters of ci.yml to ci-verdict.mjs", () => {
  assert.ok(GATE_STEPS.some((step) => step.name === "pin-tests"));
  assert.ok(PIN_TESTS.includes("tools/workflow/actions/ci-reuse/ci-wait.test.mjs"));
  for (const file of PIN_TESTS) assert.ok(existsSync(join(APP, file)), file);
});

test("US-QG-02 (issue 1765): a failing pin test fails the step, a passing one does not, also without git's variables", () => {
  const dir = mkdtempSync(join(tmpdir(), "pin-tests-"));
  try {
    const file = (name, body) => {
      const path = join(dir, name);
      writeFileSync(path, `import { test } from "node:test";\ntest("x", () => { ${body} });\n`);
      return path;
    };
    // The child sees no GIT_DIR, so a test that commits in a temporary repository stays there.
    const clean = file(
      "clean.test.mjs",
      'if (process.env.GIT_DIR !== undefined) throw new Error("GIT_DIR is set");',
    );
    const drift = file("drift.test.mjs", 'throw new Error("drift");');
    const env = { ...process.env, GIT_DIR: join(dir, "no-repository") };
    assert.equal(runPinTests([clean], { env, stdio: "ignore" }), 0);
    assert.notEqual(runPinTests([clean, drift], { env, stdio: "ignore" }), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-02 (issue 1765): only git's variables and the test context leave the environment", () => {
  const env = { PATH: "/bin", GIT_DIR: "a", GIT_INDEX_FILE: "b", NODE_TEST_CONTEXT: "c", CI: "1" };
  assert.deepEqual(pinTestEnv(env), { PATH: "/bin", CI: "1" });
});
