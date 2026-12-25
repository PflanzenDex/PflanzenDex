// US-QG-02 and US-QG-06 (issue 2289): a pull request runs the browser specs of the pages it changes, the core set for a change
// that reaches every page, and nothing for a change with no page; the nightly and the diff of a merged pull request agree.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  outputLines,
  selectSpecs,
  shardsOf,
} from "../../../packages/e2e/support/display/selection/select-specs.ts";
import { readGraph } from "../../../packages/e2e/support/display/selection/select-graph.ts";
import {
  classify,
  readImporters,
} from "../../../packages/e2e/support/display/selection/touched-screens.ts";

const HERE = fileURLToPath(new URL("./", import.meta.url));
const register = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL("../../../packages/e2e/support/display/selection/spec-units.json", import.meta.url),
    ),
    "utf8",
  ),
);
const CORE = Object.keys(register)
  .filter((file) => register[file].core === true)
  .sort();
const graph = readGraph();
const importers = readImporters();
const select = (files) => selectSpecs(files, register, graph, importers);
const fixture = (name) =>
  readFileSync(join(HERE, "fixtures", `${name}.txt`), "utf8")
    .split("\n")
    .filter(Boolean);

test("US-QG-02 a change of a web page runs the specs that open that page", () => {
  const selection = select(["app/packages/web/src/care/measure/measure-page/measure-page.tsx"]);
  assert.equal(selection.all, false);
  assert.ok(selection.specs.includes("tests/care-phases.spec.ts"));
  assert.ok(selection.specs.includes("tests/measure.spec.ts"));
  assert.ok(!selection.specs.includes("tests/light.spec.ts"));
});

test("US-QG-02 a change of a shared module runs the core set and no other spec", () => {
  const selection = select([
    "app/packages/web/src/shared/platform/routing/scroll-memory/tab-places.ts",
  ]);
  assert.deepEqual(selection.specs, CORE);
});

test("US-QG-02 a story, a unit test, a snapshot, a doc, a baseline or a perf seed selects no spec", () => {
  const selection = select([
    "app/packages/web/src/care/measure/measure-page/measure-page.stories.tsx",
    "app/packages/web/src/care/measure/measure-page/measure-page.test.tsx",
    "app/packages/web/src/care/measure/__snapshots__/measure-page.snap",
    "docs/guides/operations/parallel-work.md",
    "app/config/gates/baselines/navigation-baseline.json",
    "app/packages/api/perf/demo-seed/seed.ts",
    "app/packages/core/src/catalog/types.ts",
    "app/packages/web/.storybook/preview.tsx",
  ]);
  assert.deepEqual(selection.specs, []);
  assert.equal(selection.all, false);
});

test("US-QG-02 a change of the Makefile or a workflow runs the core set", () => {
  assert.deepEqual(select([".github/workflows/ci.yml"]).specs, CORE);
  assert.deepEqual(select(["Makefile"]).specs, CORE);
});

test("US-QG-02 a change of the Playwright config or of the selection code runs the core set", () => {
  assert.deepEqual(select(["app/packages/e2e/playwright.config.ts"]).specs, CORE);
  assert.deepEqual(
    select(["app/packages/e2e/support/display/selection/spec-units.json"]).specs,
    CORE,
  );
});

test("US-QG-02 a change of a helper that a spec imports runs that spec", () => {
  const selection = select(["app/packages/e2e/support/tab-resume.ts"]);
  assert.ok(selection.specs.includes("tests/tab-resume.spec.ts"));
});

test("US-QG-02 a file that no spec imports runs no spec", () => {
  assert.deepEqual(select(["app/packages/e2e/support/display/screens.json"]).specs, []);
});

test("US-QG-02 a spec that the register does not name runs the whole set, so nothing is skipped", () => {
  assert.equal(select(["app/packages/e2e/tests/brand-new.spec.ts"]).all, true);
});

test("US-QG-02 a gate spec of the one-screen gates is no spec of make e2e and selects nothing", () => {
  assert.deepEqual(
    select(["app/packages/e2e/tests/accessibility/routes/touched-screens.spec.ts"]).specs,
    [],
  );
});

test("US-QG-02 the shard count follows the test count, at most three, none for no test", () => {
  assert.deepEqual(shardsOf(0), []);
  assert.deepEqual(shardsOf(1), [1]);
  assert.deepEqual(shardsOf(34), [1]);
  assert.deepEqual(shardsOf(35), [1, 2]);
  assert.deepEqual(shardsOf(100), [1, 2, 3]);
  assert.deepEqual(shardsOf(10_000), [1, 2, 3]);
});

test("US-QG-02 the full set runs everything: empty spec list, three shards", () => {
  const lines = outputLines({ all: true, specs: [] }, register);
  assert.ok(lines.includes("e2e-specs="));
  const shards = lines.find((line) => line.startsWith("e2e-shards=")).slice("e2e-shards=".length);
  assert.equal(shards, "[1,2,3]");
});

test("US-QG-02 the outputs name the chosen specs by path, space separated", () => {
  const lines = outputLines(
    { all: false, specs: ["tests/light.spec.ts", "tests/care-phases.spec.ts"] },
    register,
  );
  assert.ok(lines.includes("e2e-specs=tests/light.spec.ts tests/care-phases.spec.ts"));
  assert.ok(lines.includes("e2e-shards=[1]"));
});

test("US-QG-02 no chosen spec gives no shard, so the job does not run", () => {
  assert.deepEqual(outputLines({ all: false, specs: [] }, register).slice(0, 2), [
    "e2e-specs=",
    "e2e-shards=[]",
  ]);
});

test("US-QG-02 a hub that imports a changed unit picks no spec: only the specs that open the unit run", () => {
  const file = "app/packages/web/src/care/measure/measure-page/measure-page.tsx";
  const unit = classify(file).unit;
  const importers = new Map([[unit, ["app"]]]);
  const register = {
    "tests/hub.spec.ts": { units: ["app"] },
    "tests/page.spec.ts": { units: [unit] },
  };
  const selection = selectSpecs(
    [file],
    register,
    { reverse: new Map(), config: new Set() },
    importers,
  );
  assert.deepEqual(selection, { all: false, specs: ["tests/page.spec.ts"] });
});

test("US-QG-02 PR #3255 (Konto topics as pages) runs the account specs", () => {
  const selection = select(fixture("pr-3255"));
  assert.ok(selection.specs.includes("tests/sign-in.spec.ts"));
  assert.ok(CORE.every((file) => selection.specs.includes(file)));
});

test("US-QG-02 PR #3252 (tab reopens the chain) runs its own spec and the core set", () => {
  const selection = select(fixture("pr-3252"));
  assert.ok(selection.specs.includes("tests/tab-resume.spec.ts"));
  assert.ok(CORE.every((file) => selection.specs.includes(file)));
});

test("US-QG-02 PR #3224 (catalog review and swap cap) runs the catalog specs", () => {
  const selection = select(fixture("pr-3224"));
  assert.ok(selection.specs.includes("tests/species-page-split.spec.ts"));
});

test("US-QG-02 PR #3253 (later pages out of the start chunk) runs the core set and the pages it touches", () => {
  const selection = select(fixture("pr-3253"));
  assert.ok(CORE.every((file) => selection.specs.includes(file)));
  assert.ok(selection.specs.includes("tests/accessibility/keyboard/focus-while-loading.spec.ts"));
});

test("US-QG-02 PR #2262 (the anniversary tile on Heute) runs the Heute layout spec", () => {
  const selection = select(fixture("pr-2262"));
  assert.ok(selection.specs.includes("tests/accessibility/display/today-layout.spec.ts"));
});

test("US-QG-02 the import graph of the e2e tree holds the Playwright config and the specs that import helpers", () => {
  assert.ok(graph.reverse.size > 0);
  assert.ok(graph.config.has("app/packages/e2e/playwright.config.ts"));
});
