import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { SIZES } from "../../../support/display/one-screen/judge";
import { A11Y_SIZES } from "../../../support/display/a11y/findings";
import {
  SCREENS,
  costOf,
  medianOf,
  planShards,
  screensOf,
  weightOf,
  type Screen,
} from "../../../support/display/one-screen/register";
import { shardList, MAX_SHARDS } from "../../../support/display/selection/touched-screens";
import { coverageProblems, shiftShardRows, shiftSummary } from "./merge-shards";

// US-QG-01 (issue 1485, owner decision 2026-11-07): the shards of the UI gates. Each shard runs its screens of both gates. The
// split is one partition of the register, balanced by the measured weights, and merge-shards proves the partition at the end of
// the run. Pure self-tests, no browser and no web stack; the project "one-screen" runs this file (playwright.config.ts).

// US-QG-02 (issue 2666): the matrix of the job `ui-shard` takes its shards from the job `changes` (`fromJSON`), one per 17 touched
// screens and at most MAX_SHARDS. The full register is the largest set, so its shards are the matrix of a run of every screen.
const CI_WORKFLOW = new URL("../../../../../../.github/workflows/ci.yml", import.meta.url);
const SHARDS = shardList(SCREENS.length);
const SPLIT = SHARDS.length;
const screenIds = SCREENS.map((screen) => screen.id);
// An explicit empty selection: these self-tests cover the whole register, whatever UI_SCREENS of the run names.
const shardIds = (index: number): string[] =>
  screensOf("", `${index}/${SPLIT}`, []).map((screen) => screen.id);
/** The measurements of the given shards, one per screen and size, as the reporters write them. */
const measuredOf = (indexes: number[], sizes: readonly string[]) =>
  indexes.flatMap((index) =>
    shardIds(index).flatMap((screen) => sizes.map((size) => ({ screen, size }))),
  );
const GATE_SIZES = [
  { gate: "one-screen", sizes: SIZES.map((size) => size.name) },
  { gate: "a11y-routes", sizes: A11Y_SIZES.map((size) => size.name) },
];

test("US-QG-01 self-test: the shards of a gate together measure every screen and size exactly once", () => {
  const screens = ["a", "b"];
  const sizes = ["s1", "s2"];
  const all = screens.flatMap((screen) => sizes.map((size) => ({ screen, size })));
  expect(coverageProblems(all, screens, sizes)).toEqual([]);
  expect(coverageProblems(all.slice(1), screens, sizes)[0]).toContain("not measured (1)");
  expect(coverageProblems([...all, ...all.slice(0, 1)], screens, sizes)[0]).toContain(
    "measured more than once",
  );
  expect(coverageProblems([...all, { screen: "x", size: "s1" }], screens, sizes)[0]).toContain(
    "not in the register",
  );
});

test.describe("US-QG-01 self-test: the shards of the UI gates", () => {
  test("US-QG-02 self-test: the full register splits into the shards 1 to 10 (MAX_SHARDS), and ci.yml takes its matrix from the changes job", () => {
    expect(SHARDS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(MAX_SHARDS).toBe(10);
    // The Free plan runs at most 20 jobs at once; one job per shard keeps the UI gates inside that budget.
    expect(SPLIT).toBeLessThanOrEqual(10);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file of the repository
    expect(readFileSync(CI_WORKFLOW, "utf8")).toContain(
      "shard: ${{ fromJSON(needs.changes.outputs.ui-shards) }}",
    );
  });

  test("US-QG-01 self-test: the shards of the CI matrix hold every screen of the register once, in both gates", () => {
    for (const { gate, sizes } of GATE_SIZES) {
      expect(coverageProblems(measuredOf(SHARDS, sizes), screenIds, sizes), gate).toEqual([]);
    }
  });

  test("US-QG-01 self-test: a shard that is missing, or a screen measured twice, fails the merge proof", () => {
    const sizes = SIZES.map((size) => size.name);
    expect(coverageProblems(measuredOf([1, 2, 3], sizes), screenIds, sizes)[0]).toContain(
      "not measured",
    );
    const doubled = [...measuredOf(SHARDS, sizes), ...measuredOf([1], sizes)];
    expect(coverageProblems(doubled, screenIds, sizes)[0]).toContain("measured more than once");
  });

  test("US-QG-01 self-test: the split is balanced: no shard exceeds the mean cost of the shards by more than 10 %", () => {
    const loads = SHARDS.map((index) => shardIds(index).reduce((sum, id) => sum + costOf(id), 0));
    const mean = loads.reduce((sum, load) => sum + load, 0) / SPLIT;
    for (const load of loads) expect(load).toBeLessThanOrEqual(mean * 1.1);
  });

  test("US-QG-01 self-test: the split does not depend on the order of the register", () => {
    expect(new Map(planShards([...SCREENS].reverse(), SPLIT))).toEqual(
      new Map(planShards(SCREENS, SPLIT)),
    );
  });

  test("US-QG-01 self-test: a screen without a weight counts as the median of its gate and still gets a shard", () => {
    expect(weightOf("one-screen", "a-new-screen")).toBe(medianOf("one-screen"));
    expect(weightOf("a11y-routes", "a-new-screen")).toBe(medianOf("a11y-routes"));
    const fresh: Screen = {
      id: "a-new-screen",
      account: "test2",
      path: "/today",
      kind: "overview",
      state: "many",
    };
    const plan = planShards([...SCREENS, fresh], SPLIT);
    expect(plan.size).toBe(SCREENS.length + 1);
    expect(plan.get("a-new-screen")).toBeGreaterThanOrEqual(1);
  });

  test("US-QG-01 self-test: a shard is i/n with 1 <= i <= n, and SCREEN with SHARD is refused", () => {
    expect(() => screensOf("", "5/4", [])).toThrow("must be i/n");
    expect(() => screensOf("", "0/4", [])).toThrow("must be i/n");
    expect(() => screensOf("", "two", [])).toThrow("must be i/n");
    expect(() => screensOf("today", "1/4", [])).toThrow("cannot be combined with SHARD");
    expect(screensOf("", "", [])).toEqual(SCREENS);
    expect(screensOf("today", "", [])).toHaveLength(1);
  });
});

// US-QS-14, DS-52, issue 1697, #1729: the merged job summary carries the layout-shift section, read from every shard folder.
test("US-QS-14 the merged summary carries the layout-shift section, read from the shard folders (#1729)", () => {
  const dir = mkdtempSync(join(tmpdir(), "shift-shards-"));
  try {
    const shard = join(dir, "shard2", "one-screen-report", "shift", "results");
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a temporary folder that this test makes with mkdtempSync
    mkdirSync(shard, { recursive: true });
    const row = {
      screen: "today",
      size: "390x844",
      cls: 0.02,
      raw: 0.02,
      skeleton: true,
      worst: "li",
    };
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a temporary folder that this test makes with mkdtempSync
    writeFileSync(join(shard, "today.json"), JSON.stringify([row]));
    expect(shiftShardRows(dir)).toEqual([row]);
    expect(shiftSummary([])).toBe("");
    expect(shiftSummary([row])).toContain(
      "## Layout shift on a cold load (US-QS-14, DS-52, issue 1697)",
    );
    expect(shiftSummary([row])).toMatch(/Reported, not yet blocking|Blocking:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-01 self-test: a screen with its own sizes is due only at those (issue 2431)", () => {
  const own = (screen: string) => (screen === "new" ? ["s1"] : ["s1", "s2"]);
  const rows = [
    { screen: "old", size: "s1" },
    { screen: "old", size: "s2" },
    { screen: "new", size: "s1" },
  ];
  expect(coverageProblems(rows, ["old", "new"], ["s1", "s2"], own)).toEqual([]);
  expect(coverageProblems(rows.slice(0, 2), ["old", "new"], ["s1", "s2"], own)[0]).toContain(
    "not measured (1)",
  );
  expect(
    coverageProblems(
      [...rows, { screen: "new", size: "s2" }],
      ["old", "new"],
      ["s1", "s2"],
      own,
    )[0],
  ).toContain("not in the register");
});

test("US-QG-02 self-test: the shards of a partial run cover its own screens exactly once, so the merge proof passes for them", () => {
  const ids = ["today", "collection", "welcome", "friends"];
  const sizes = SIZES.map((size) => size.name);
  const measured = [1, 2].flatMap((index) =>
    screensOf("", `${index}/2`, ids).flatMap((screen) =>
      sizes.map((size) => ({ screen: screen.id, size })),
    ),
  );
  expect(coverageProblems(measured, ids, sizes)).toEqual([]);
  expect(coverageProblems(measured.slice(1), ids, sizes)[0]).toContain("not measured (1)");
});
