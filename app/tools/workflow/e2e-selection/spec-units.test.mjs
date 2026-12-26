// US-QG-02 (issue 2289): the register of the browser specs (spec-units.json) names every spec that `make e2e` runs, with the
// web units it opens or the reason it opens none. A spec that is missing from the register, a register entry that names no
// file or no unit, or a spec without a unit fails here, before a pull request can select the wrong specs.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  isRunSpec,
  uiGateSpecs,
} from "../../../packages/e2e/support/display/selection/run-specs.ts";

const APP = fileURLToPath(new URL("../../../", import.meta.url));
const E2E = join(APP, "packages/e2e");
const WEB_SRC = join(APP, "packages/web/src");
const register = JSON.parse(
  readFileSync(join(E2E, "support/display/selection/spec-units.json"), "utf8"),
);
const entries = Object.entries(register);
const runSpecs = readdirSync(join(E2E, "tests"), { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".spec.ts"))
  .map((file) => `tests/${file}`)
  .filter((file) => isRunSpec(file));

test("US-QG-02 every spec that make e2e runs has an entry in the register", () => {
  const missing = runSpecs.filter((file) => !Object.hasOwn(register, file));
  assert.deepEqual(missing, [], "add these specs to spec-units.json with their web units");
});

test("US-QG-02 every register entry names a spec that make e2e runs and that exists", () => {
  for (const [file] of entries) {
    assert.ok(isRunSpec(file), `${file} is not a spec that make e2e runs`);
    assert.ok(existsSync(join(E2E, file)), `${file} does not exist`);
  }
});

test("US-QG-02 every register entry names web units that exist, or says why it has none", () => {
  for (const [file, entry] of entries) {
    assert.ok(Array.isArray(entry.units), `${file}: units is a list`);
    assert.equal(new Set(entry.units).size, entry.units.length, `${file}: a unit is named twice`);
    for (const unit of entry.units) {
      assert.ok(existsSync(join(WEB_SRC, unit)), `${file}: web unit ${unit} does not exist`);
    }
    if (entry.units.length === 0)
      assert.ok(entry.support?.length > 0, `${file}: no unit, so the entry needs a support reason`);
    if (entry.core !== undefined) assert.equal(typeof entry.core, "boolean", `${file}: core`);
  }
});

test("US-QG-02 every register key is a plain path, as it goes into a make recipe and a GitHub output", () => {
  for (const [file] of entries)
    assert.match(file, /^tests\/[A-Za-z0-9._/-]+\.spec\.ts$/, `${file} has an unsafe character`);
});

test("US-QG-02 the core set names the sign-in, the tab and Back, one form, one list and the keyboard", () => {
  const core = entries.filter(([, entry]) => entry.core === true).map(([file]) => file);
  assert.deepEqual(core.sort(), [
    "tests/accessibility/keyboard/focus-while-loading.spec.ts",
    "tests/accessibility/keyboard/form-keyboard.spec.ts",
    "tests/accessibility/keyboard/shortcut-overview-focus.spec.ts",
    "tests/accessibility/lists/letter-strip.spec.ts",
    "tests/route-transition.spec.ts",
    "tests/sign-in-back.spec.ts",
    "tests/sign-in.spec.ts",
    "tests/sign-out-back.spec.ts",
    "tests/tab-resume.spec.ts",
  ]);
});

test("US-QG-02 (issue 3307) every shard judges its screens, and one shard alone runs the self-tests of a UI gate", () => {
  const selfTests = {
    "one-screen": ["one-screen-self-test", "merge-shards", "touched-screens", "selection"],
    "a11y-routes": ["a11y-routes-self-test"],
  };
  for (const [gate, names] of Object.entries(selfTests)) {
    const runs = (name, shard) => {
      const file = readdirSync(join(E2E, "tests"), { recursive: true })
        .map(String)
        .find((path) => path.endsWith(`/${name}.spec.ts`));
      assert.ok(file, `${name}.spec.ts does not exist`);
      return uiGateSpecs(gate, shard).some((spec) => spec.test(`tests/${file}`));
    };
    for (const count of [1, 2, 10]) {
      const shards = Array.from({ length: count }, (_, i) => `${i + 1}/${count}`);
      assert.deepEqual(
        shards.filter((shard) => runs(gate, shard)),
        shards,
      );
      for (const name of names)
        assert.deepEqual(
          shards.filter((shard) => runs(name, shard)),
          [`${count}/${count}`],
          name,
        );
    }
    for (const name of [gate, ...names]) assert.ok(runs(name, ""), `${name} without shards`);
  }
});
