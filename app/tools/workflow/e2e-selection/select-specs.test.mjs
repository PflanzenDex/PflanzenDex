// US-QG-02 and US-QG-06 (issue 2289): a pull request runs the browser specs of the pages it changes, the core set for a change
// that reaches every page, and nothing for a change with no page; the nightly and the diff of a merged pull request agree.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  countTests,
  outputLines,
  selectSpecs,
  shardsOf,
} from "../../../packages/e2e/support/display/selection/select-specs.ts";
import { REPO, readGraph } from "../../../packages/e2e/support/display/selection/select-graph.ts";
import {
  classify,
  readImporters,
} from "../../../packages/e2e/support/display/selection/touched-screens.ts";
import { UNREAD_GATES } from "../../../packages/e2e/support/display/selection/ui-scope.ts";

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
  const specs = select(["app/packages/web/src/care/measure/measure-page/measure-page.tsx"]);
  assert.ok(specs.includes("tests/care-phases.spec.ts"));
  assert.ok(specs.includes("tests/measure.spec.ts"));
  assert.ok(!specs.includes("tests/light.spec.ts"));
});

test("US-QG-02 a change of a shared module runs the core set and no other spec", () => {
  const specs = select([
    "app/packages/web/src/shared/platform/routing/scroll-memory/tab-places.ts",
  ]);
  assert.deepEqual(specs, CORE);
});

test("US-QG-02 a story, a unit test, a snapshot, a doc, a baseline or a perf seed selects no spec", () => {
  const specs = select([
    "app/packages/web/src/care/measure/measure-page/measure-page.stories.tsx",
    "app/packages/web/src/care/measure/measure-page/measure-page.test.tsx",
    "app/packages/web/src/care/measure/__snapshots__/measure-page.snap",
    "docs/guides/operations/parallel-work.md",
    "app/config/gates/baselines/navigation-baseline.json",
    "app/packages/api/perf/demo-seed/seed.ts",
    "app/packages/core/src/catalog/types.ts",
    "app/packages/web/.storybook/preview.tsx",
  ]);
  assert.deepEqual(specs, []);
});

test("US-QG-02 a change of the Makefile, of ci.yml or of its setup action runs the core set and all screens", () => {
  for (const file of [
    ".github/workflows/ci.yml",
    ".github/actions/setup-app/action.yml",
    "Makefile",
  ]) {
    assert.deepEqual(select([file]), CORE, file);
    assert.deepEqual(classify(file), { kind: "all" }, file);
  }
});

test("US-QG-02 (issue 2895) a file that no UI gate reads selects no screen and no spec: another workflow, a file of the host, a device-check flow, a baseline of another check", () => {
  for (const file of [
    ".github/workflows/deploy.yml",
    ".github/workflows/nightly.yml",
    ".github/CODEOWNERS",
    ".github/dependabot.yml",
    "app/packages/e2e/support/device-check/flows/friends/friend-request.flow.ts",
    ...UNREAD_GATES,
  ]) {
    assert.deepEqual(classify(file), { kind: "ignored" }, file);
    assert.deepEqual(select([file]), [], file);
  }
});

test("US-QG-02 (issue 2895) a gate file that a UI gate reads, or that no list names, still selects all screens", () => {
  for (const name of [
    "quality-limits.json",
    "sheet-register.json",
    "new-file.json",
    "baselines/a11y-routes-baseline.json",
    "baselines/layout-shift-baseline.json",
    "baselines/navigation-baseline.json",
    "baselines/one-screen-baseline.json",
  ])
    assert.deepEqual(classify(`app/config/gates/${name}`), { kind: "all" }, name);
});

test("US-QG-02 (issue 2895) no file of the e2e or web package names a gate file of the unread list, and each one exists", () => {
  const selection = "app/packages/e2e/support/display/selection/ui-scope.ts";
  for (const file of UNREAD_GATES) {
    assert.ok(existsSync(join(REPO, file)), file);
    const name = file.slice(file.lastIndexOf("/") + 1);
    const readers = spawnSync(
      "git",
      [
        "grep",
        "-lF",
        "-e",
        `/${name}`,
        "-e",
        `"${name}`,
        "--",
        "app/packages/e2e",
        "app/packages/web",
        `:!${selection}`,
      ],
      { cwd: REPO, encoding: "utf8" },
    );
    // git grep ends with 1 when nothing matches; any other status than that is a reader or a broken search.
    assert.equal(readers.status, 1, `${name}: ${readers.stdout}${readers.stderr}`);
  }
});

test("US-QG-02 a change of the Playwright config or of the selection code runs the core set", () => {
  assert.deepEqual(select(["app/packages/e2e/playwright.config.ts"]), CORE);
  assert.deepEqual(select(["app/packages/e2e/support/display/selection/spec-units.json"]), CORE);
});

test("US-QG-02 a change of a Playwright reporter, or of what it imports, runs the core set (the config names the reporters as paths)", () => {
  for (const file of [
    "app/packages/e2e/support/display/reporter.ts",
    "app/packages/e2e/support/device-check/report.ts",
    "app/packages/e2e/support/display/a11y/reporter.ts",
    "app/packages/e2e/support/display/one-screen/judge.ts",
  ])
    assert.deepEqual(select([file]), CORE, file);
});

test("US-QG-02 a change of a helper that a spec imports runs that spec", () => {
  assert.ok(
    select(["app/packages/e2e/support/tab-resume.ts"]).includes("tests/tab-resume.spec.ts"),
  );
});

test("US-QG-02 a file that no spec imports runs no spec", () => {
  assert.deepEqual(select(["app/packages/e2e/support/display/screens.json"]), []);
});

test("US-QG-02 a changed spec the register does not name runs itself (the register test names it)", () => {
  const present = new Set(["app/packages/e2e/tests/brand-new.spec.ts"]);
  const fresh = { reverse: new Map(), config: new Set(), present };
  assert.deepEqual(
    selectSpecs(["app/packages/e2e/tests/brand-new.spec.ts"], register, fresh, new Map()),
    ["tests/brand-new.spec.ts"],
  );
});

test("US-QG-02 a deleted spec selects nothing, also when the register names it", () => {
  assert.deepEqual(select(["app/packages/e2e/tests/brand-new.spec.ts"]), []);
  const deleted = { reverse: graph.reverse, config: graph.config, present: new Set() };
  assert.deepEqual(
    selectSpecs(["app/packages/e2e/tests/sign-in.spec.ts"], register, deleted, importers),
    [],
  );
});

test("US-QG-02 a gate spec of the one-screen gates is no spec of make e2e and selects nothing", () => {
  assert.deepEqual(
    select(["app/packages/e2e/tests/accessibility/routes/touched-screens.spec.ts"]),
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

test("US-QG-02 a spec counts at least one test, so a chosen spec always gets a shard", () => {
  assert.equal(countTests(""), 1);
  assert.equal(countTests("import x from 'y';\n"), 1);
  assert.equal(countTests("test('a', () => {});\n  test('b', () => {});\n"), 2);
  assert.deepEqual(shardsOf(countTests("")), [1]);
});

test("US-QG-02 the full set runs everything: empty spec list, three shards", () => {
  const lines = outputLines(Object.keys(register).sort(), true);
  assert.ok(lines.includes("e2e-specs="));
  const shards = lines.find((line) => line.startsWith("e2e-shards=")).slice("e2e-shards=".length);
  assert.equal(shards, "[1,2,3]");
});

test("US-QG-02 the outputs name the chosen specs by path, space separated", () => {
  const lines = outputLines(["tests/light.spec.ts", "tests/care-phases.spec.ts"], false);
  assert.ok(lines.includes("e2e-specs=tests/light.spec.ts tests/care-phases.spec.ts"));
  assert.ok(lines.includes("e2e-shards=[1]"));
});

test("US-QG-02 no chosen spec gives no shard, so the job does not run", () => {
  assert.deepEqual(outputLines([], false).slice(0, 2), ["e2e-specs=", "e2e-shards=[]"]);
});

test("US-QG-02 the selection CLI runs with plain node: no loader, no dependency (issue 2289)", () => {
  const cli = fileURLToPath(
    new URL("../../../packages/e2e/support/display/selection/select-specs.ts", import.meta.url),
  );
  const run = spawnSync(process.execPath, [cli, "HEAD..HEAD"], { cwd: REPO, encoding: "utf8" });
  assert.equal(run.stderr, "");
  assert.equal(run.status, 0);
  assert.equal(run.stdout, "e2e-specs=\ne2e-shards=[]\ne2e-count=0\n");
});

test("US-QG-02 a changed hub runs its own specs (the area parts)", () => {
  const file = "app/packages/web/src/app/destinations/area-parts/area-part.tsx";
  const hubSpecs = { "tests/parts.spec.ts": { units: ["app/destinations/area-parts"] } };
  const present = new Set(["app/packages/e2e/tests/parts.spec.ts"]);
  const fresh = { reverse: new Map(), config: new Set(), present };
  assert.deepEqual(selectSpecs([file], hubSpecs, fresh, new Map()), ["tests/parts.spec.ts"]);
});

test("US-QG-02 a direct importer of a changed unit runs its own specs, a hub importer none, and no importer of an importer", () => {
  const file = "app/packages/web/src/care/measure/measure-page/measure-page.tsx";
  const unit = classify(file).unit;
  const fresh = {
    register: {
      "tests/hub.spec.ts": { units: ["app"] },
      "tests/page.spec.ts": { units: [unit] },
      "tests/light.spec.ts": { units: ["light"] },
      "tests/second.spec.ts": { units: ["second"] },
    },
    present: new Set([
      "app/packages/e2e/tests/hub.spec.ts",
      "app/packages/e2e/tests/page.spec.ts",
      "app/packages/e2e/tests/light.spec.ts",
      "app/packages/e2e/tests/second.spec.ts",
    ]),
  };
  const direct = new Map([
    [unit, new Set(["app", "light"])],
    ["light", new Set(["second"])],
  ]);
  const specs = selectSpecs(
    [file],
    fresh.register,
    { reverse: new Map(), config: new Set(), present: fresh.present },
    direct,
  );
  assert.deepEqual(specs, ["tests/light.spec.ts", "tests/page.spec.ts"]);
});

test("US-QG-02 PR #3255 (Konto topics as pages) runs the account specs", () => {
  const specs = select(fixture("pr-3255"));
  assert.ok(specs.includes("tests/sign-in.spec.ts"));
  assert.ok(CORE.every((file) => specs.includes(file)));
});

test("US-QG-02 PR #3252 (tab reopens the chain) runs its own spec and the core set", () => {
  const specs = select(fixture("pr-3252"));
  assert.ok(specs.includes("tests/tab-resume.spec.ts"));
  assert.ok(CORE.every((file) => specs.includes(file)));
});

test("US-QG-02 PR #3224 (catalog review and swap cap) runs the catalog specs", () => {
  assert.ok(select(fixture("pr-3224")).includes("tests/species-page-split.spec.ts"));
});

test("US-QG-02 PR #3253 (later pages out of the start chunk) runs the core set and the pages it touches", () => {
  const specs = select(fixture("pr-3253"));
  assert.ok(CORE.every((file) => specs.includes(file)));
  assert.ok(specs.includes("tests/accessibility/keyboard/focus-while-loading.spec.ts"));
});

test("US-QG-02 PR #2262 (the anniversary tile on Heute) runs the Heute layout spec", () => {
  assert.ok(
    select(fixture("pr-2262")).includes("tests/accessibility/display/today-layout.spec.ts"),
  );
});

test("US-QG-02 the import graph of the e2e tree holds the Playwright config and the specs that import helpers", () => {
  assert.ok(graph.reverse.size > 0);
  assert.ok(graph.config.has("app/packages/e2e/playwright.config.ts"));
  assert.ok(graph.present.has("app/packages/e2e/tests/sign-in.spec.ts"));
  assert.ok(REPO.endsWith("/"));
});
