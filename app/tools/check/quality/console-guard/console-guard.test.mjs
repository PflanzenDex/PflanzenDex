import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { installConsoleGuard } from "./console-guard.mjs";

function setup() {
  const printed = [];
  const target = { error: (...a) => printed.push(a), warn: (...a) => printed.push(a) };
  const hooks = {};
  installConsoleGuard({
    afterEach: (f) => (hooks.each = f),
    afterAll: (f) => (hooks.all = f),
    target,
  });
  return { target, hooks, printed };
}

test("US-QG-07: a test without output passes", () => {
  const { hooks } = setup();
  hooks.each();
  hooks.all();
});

for (const [level, expected] of [
  ["error", /console\.error: boom/],
  ["warn", /console\.warn: boom/],
]) {
  test(`US-QG-07: console.${level} fails the test, is still printed and is reported once`, () => {
    const { target, hooks, printed } = setup();
    target[level]("boom\nstack");
    assert.equal(printed.length, 1);
    assert.throws(hooks.each, expected);
    hooks.all();
  });
}

test("US-QG-07: output after the last test is reported at the end of the file", () => {
  const { target, hooks } = setup();
  hooks.each();
  target.error("late timer");
  assert.throws(hooks.all, /late timer/);
});

test("US-QG-07: a spy that a test puts on top and restores keeps the guard", () => {
  const { target, hooks } = setup();
  const guarded = target.error;
  target.error = () => {};
  target.error("provoked");
  target.error = guarded;
  hooks.each();
  target.error("unexpected");
  assert.throws(hooks.each, /unexpected/);
});

test("US-QG-07: the web test setup installs the guard", () => {
  const setupFile = new URL(
    "../../../../packages/web/src/shared/testing/test-setup/test-setup.tsx",
    import.meta.url,
  );
  assert.match(
    readFileSync(setupFile, "utf8"),
    /^installConsoleGuard\(\{ afterEach, afterAll \}\);$/m,
  );
});
