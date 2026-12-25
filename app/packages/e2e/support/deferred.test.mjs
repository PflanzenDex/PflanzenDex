// US-QG-02 (issue 2289): the switch of the deferred criteria. Plain node: the helper is TypeScript, loaded by type stripping.
import { test } from "node:test";
import assert from "node:assert/strict";

const { deferredNames, deferredOn, textSizesOn } = await import(
  new URL("./deferred.ts", import.meta.url).href
);

test("US-QG-02 without E2E_DEFERRED no deferred group runs and the text size stays at 100 %", () => {
  assert.deepEqual(deferredNames({}), []);
  assert.equal(deferredOn("text-200", {}), false);
  assert.deepEqual(textSizesOn({}), [100]);
});

test("US-QG-02 E2E_DEFERRED=text-200 turns the 200 % checks on, also among other spaces and empty entries", () => {
  assert.equal(deferredOn("text-200", { E2E_DEFERRED: "text-200" }), true);
  assert.equal(deferredOn("text-200", { E2E_DEFERRED: " , text-200 ," }), true);
  assert.deepEqual(textSizesOn({ E2E_DEFERRED: "text-200" }), [100, 200]);
});

test("US-QG-02 an unknown group name fails loudly instead of switching nothing on", () => {
  assert.throws(
    () => deferredNames({ E2E_DEFERRED: "text200" }),
    /names no deferred group: text200/,
  );
});

test("US-QG-02 each deferred group is its own switch: naming one leaves the others off", () => {
  const groups = ["text-200", "orientation", "text-spacing", "zoom-400", "forced-colors"];
  for (const group of groups) {
    assert.deepEqual(deferredNames({ E2E_DEFERRED: group }), [group]);
    assert.equal(deferredOn(group, { E2E_DEFERRED: group }), true);
  }
  assert.equal(deferredOn("forced-colors", { E2E_DEFERRED: "text-200,orientation" }), false);
  assert.equal(deferredOn("text-200", { E2E_DEFERRED: "text-200,forced-colors" }), true);
});

test("US-QG-02 reduced motion is no deferred group: its two short tests stay in the blocking run", () => {
  assert.throws(() => deferredNames({ E2E_DEFERRED: "reduced-motion" }), /names no deferred group/);
});
