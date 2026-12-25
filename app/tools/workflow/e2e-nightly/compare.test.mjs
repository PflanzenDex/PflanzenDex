// US-QG-06 (issue 2289): the nightly names the browser specs that fail for the first time, still fail or are green again against
// the previous nightly, and the merged pull requests between the two commits. Without a previous result it says "unknown", never
// "new" (P-08); without a current result it says so too.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRuns, mergedPulls, outcomesOf, render } from "./compare.mjs";

/** A Playwright JSON report with one spec file per entry: [file, [status per test]] (statuses as Playwright names them). */
function report(files) {
  return {
    suites: [
      {
        title: "",
        file: "",
        specs: [],
        suites: Object.entries(files).map(([file, statuses]) => ({
          title: file,
          file,
          specs: [
            {
              title: "a test",
              file,
              tests: statuses.map((status) => ({
                projectName: "mobil",
                status,
                results: [{ status: status === "skipped" ? "skipped" : "passed" }],
              })),
            },
          ],
          suites: [],
        })),
      },
    ],
  };
}

test("US-QG-06 a spec that fails now and passed in the previous nightly fails for the first time", () => {
  const current = report({ "care-phases.spec.ts": ["unexpected"] });
  const previous = report({ "care-phases.spec.ts": ["expected"] });
  const result = compareRuns({ current, previous, commits: [] });
  assert.deepEqual(result.firstTime, ["care-phases.spec.ts"]);
  assert.deepEqual(result.stillFails, []);
});

test("US-QG-06 a spec that fails in both nightlies still fails", () => {
  const current = report({ "keyboard.spec.ts": ["expected", "unexpected"] });
  const previous = report({ "keyboard.spec.ts": ["unexpected"] });
  const result = compareRuns({ current, previous, commits: [] });
  assert.deepEqual(result.stillFails, ["keyboard.spec.ts"]);
  assert.deepEqual(result.firstTime, []);
});

test("US-QG-06 a spec that failed in the previous nightly and passes now is green again", () => {
  const current = report({ "sign-in.spec.ts": ["expected"] });
  const previous = report({ "sign-in.spec.ts": ["unexpected"] });
  const result = compareRuns({ current, previous, commits: [] });
  assert.deepEqual(result.greenAgain, ["sign-in.spec.ts"]);
});

test("US-QG-06 a flaky spec (passed after a retry) counts as green, not as failing", () => {
  const current = report({ "reflow.spec.ts": ["flaky"] });
  const previous = report({ "reflow.spec.ts": ["unexpected"] });
  const result = compareRuns({ current, previous, commits: [] });
  assert.deepEqual(result.firstTime, []);
  assert.deepEqual(result.greenAgain, ["reflow.spec.ts"]);
});

test("US-QG-06 without a previous nightly every failing spec is unknown, never new", () => {
  const current = report({ "form-bar.spec.ts": ["unexpected"] });
  const result = compareRuns({ current, previous: null, commits: [] });
  assert.deepEqual(result.unknown, ["form-bar.spec.ts"]);
  assert.deepEqual(result.firstTime, []);
  assert.match(render(result), /Unknown \(no previous result/);
});

test("US-QG-06 a spec the previous nightly does not name is unknown, not first time", () => {
  const current = report({ "new-thing.spec.ts": ["unexpected"] });
  const previous = report({ "care-phases.spec.ts": ["expected"] });
  const result = compareRuns({ current, previous, commits: [] });
  assert.deepEqual(result.unknown, ["new-thing.spec.ts"]);
});

test("US-QG-06 without a current result the nightly says so and names nothing as failing", () => {
  const result = compareRuns({ current: null, previous: report({}), commits: [] });
  assert.equal(result.currentMissing, true);
  assert.deepEqual(result.firstTime, []);
  assert.match(render(result), /No result of this run/);
});

test("US-QG-06 no comment when nothing is red and nothing turned green again", () => {
  const current = report({ "care-phases.spec.ts": ["expected"] });
  const previous = report({ "care-phases.spec.ts": ["expected"] });
  assert.equal(render(compareRuns({ current, previous, commits: [] })), null);
});

test("US-QG-06 the merged pull requests come from the commit subjects of squash merges", () => {
  const commits = [
    "feat(qs): Konto topics that are read open as pages (US-QS-32) (#3255)",
    "chore(dev): claim issue-2289 (#2289)",
    "docs: a commit without a pull request",
  ];
  assert.deepEqual(mergedPulls(commits), [3255, 2289]);
});

test("US-QG-06 the comment lists the merged pull requests between the two nightlies", () => {
  const current = report({ "care-phases.spec.ts": ["unexpected"] });
  const previous = report({ "care-phases.spec.ts": ["expected"] });
  const result = compareRuns({
    current,
    previous,
    commits: ["fix(qs): a tab reopens every page (US-QS-32) (#3252)"],
  });
  assert.match(render(result), /#3252/);
});

test("US-QG-06 outcomes are read per file, a skipped-only spec is not a result", () => {
  const outcomes = outcomesOf(report({ "a.spec.ts": ["skipped"], "b.spec.ts": ["unexpected"] }));
  assert.equal(outcomes.has("a.spec.ts"), false);
  assert.equal(outcomes.get("b.spec.ts"), "red");
});

test("US-QG-06 a report that holds no executed test (a setup failure) is a missing result, not all fine", () => {
  const skippedOnly = compareRuns({
    current: report({ "a.spec.ts": ["skipped"] }),
    previous: report({ "a.spec.ts": ["expected"] }),
    commits: [],
  });
  assert.equal(skippedOnly.currentMissing, true);
  assert.match(render(skippedOnly), /No result of this run/);
  const noSpecs = compareRuns({ current: report({}), previous: null, commits: [] });
  assert.equal(noSpecs.currentMissing, true);
  assert.match(render(noSpecs), /holds no executed test/);
});

test("US-QG-06 a previous report with no executed test is no previous result: its red specs are unknown", () => {
  const current = report({ "form-bar.spec.ts": ["unexpected"] });
  const result = compareRuns({ current, previous: report({}), commits: [] });
  assert.deepEqual(result.unknown, ["form-bar.spec.ts"]);
  assert.deepEqual(result.firstTime, []);
});
