// US-QG-02 (issue 2666): the counts and the text of the warning tier of the accessibility gate, and the rolling issue. The gh calls
// are a fake here; the folder of the results is a temporary one.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  countA11y,
  countFile,
  countOneScreen,
  describeFile,
  summarizeA11y,
  UNKNOWN,
} from "./counts.mjs";
import {
  countsIn,
  dayOf,
  FINDINGS_NOTE,
  main,
  publish,
  renderComment,
  renderIssueBody,
  runLine,
} from "./report.mjs";

const run = {
  date: "2026-11-28",
  runUrl: "https://example.test/runs/1",
  counts: {
    reducedMotion: "1 element (keyboard reach: 1 on 1 screen)",
  },
};

/** One finding of a screen: the kind, the rule and the number of elements. */
const finding = (kind, rule, count) => ({ kind, rule, count, nodes: [] });
/** The results of one screen at one size. */
const at = (screen, size, ...findings) => ({ screen, size, findings });

test("US-QG-02 one-screen: a screen and size that fails counts once; a fitting one does not", () => {
  const results = [
    { screen: "today", size: "360x640@200%", failures: ["page 1.20"] },
    { screen: "today", size: "390x844", failures: [] },
    { screen: "wishlist", size: "360x640@200%", failures: ["cap", "inner 2.00"] },
  ];
  assert.equal(countOneScreen(results), 2);
  assert.equal(countOneScreen([]), 0);
});

test("US-QG-02 a11y: the findings count is the sum of the elements over every screen, check and rule", () => {
  const results = [
    {
      screen: "a",
      size: "390x844",
      findings: [{ kind: "axe", rule: "label", count: 2, nodes: [] }],
    },
    {
      screen: "b",
      size: "1920x1080",
      findings: [
        { kind: "keyboard", rule: "reach", count: 1, nodes: [] },
        { kind: "axe", rule: "color-contrast", count: 3, nodes: [] },
      ],
    },
    { screen: "c", size: "390x844", findings: [] },
  ];
  assert.equal(countA11y(results), 6);
});

test("US-QG-02 a missing results file is unknown, never 0 (P-10); a file that is no list of results is unknown too", () => {
  assert.equal(countFile("one-screen", undefined), UNKNOWN);
  assert.equal(countFile("a11y", "{}"), UNKNOWN);
  assert.equal(countFile("a11y", "[]"), "0");
  assert.equal(countFile("one-screen", JSON.stringify([{ failures: ["x"] }])), "1");
});

test("US-QG-02 summarizeA11y: elements, distinct screens and per rule its elements and screens, most elements first", () => {
  const results = [
    at(
      "a",
      "390x844",
      finding("keyboard", "focus-visible", 4),
      finding("axe", "color-contrast", 1),
    ),
    at("a", "1920x1080", finding("keyboard", "focus-visible", 3)),
    at("b", "390x844", finding("keyboard", "focus-visible", 2), finding("keyboard", "reach", 5)),
  ];
  assert.deepEqual(summarizeA11y(results), {
    elements: 15,
    screens: 2,
    rules: [
      { rule: "keyboard focus-visible", elements: 9, screens: 2 },
      { rule: "keyboard reach", elements: 5, screens: 1 },
      { rule: "axe color-contrast", elements: 1, screens: 1 },
    ],
  });
});

test("US-QG-02 summarizeA11y: the same screen at two sizes counts once as a screen, and its elements add up", () => {
  const results = [
    at("today", "390x844", finding("keyboard", "focus-visible", 2)),
    at("today", "1920x1080", finding("keyboard", "focus-visible", 3)),
  ];
  assert.deepEqual(summarizeA11y(results), {
    elements: 5,
    screens: 1,
    rules: [{ rule: "keyboard focus-visible", elements: 5, screens: 1 }],
  });
});

test("US-QG-02 summarizeA11y: ties in elements sort by rule name; an empty run and a clean screen have no rules", () => {
  const tied = [
    at(
      "x",
      "390x844",
      finding("keyboard", "skip-link", 2),
      finding("axe", "label", 2),
      finding("keyboard", "no-trap", 2),
    ),
  ];
  assert.deepEqual(
    summarizeA11y(tied).rules.map((rule) => rule.rule),
    ["axe label", "keyboard no-trap", "keyboard skip-link"],
  );
  assert.deepEqual(summarizeA11y([]), { elements: 0, screens: 0, rules: [] });
  assert.deepEqual(summarizeA11y([at("c", "390x844")]), { elements: 0, screens: 0, rules: [] });
});

test("US-QG-02 the findings text names the elements and the rule with its elements on its screens", () => {
  const sixScreens = ["s1", "s2", "s3", "s4", "s5", "s6"].map((id, i) =>
    at(id, "390x844", finding("keyboard", "focus-visible", i < 2 ? 3 : 2)),
  );
  assert.equal(
    describeFile("a11y", JSON.stringify(sixScreens)),
    "14 elements (keyboard focus-visible: 14 on 6 screens)",
  );
});

test("US-QG-02 the findings text names at most three rules and then ... when there are more", () => {
  const results = [
    at("s1", "390x844", finding("keyboard", "focus-visible", 2), finding("axe", "label", 1)),
    at(
      "s2",
      "390x844",
      finding("keyboard", "focus-visible", 2),
      finding("axe", "color-contrast", 2),
    ),
    at("s3", "390x844", finding("keyboard", "focus-visible", 2), finding("keyboard", "reach", 2)),
    at("s4", "390x844", finding("keyboard", "focus-visible", 2)),
  ];
  assert.equal(
    describeFile("a11y", JSON.stringify(results)),
    "13 elements (keyboard focus-visible: 8 on 4 screens, axe color-contrast: 2 on 1 screen, keyboard reach: 2 on 1 screen, ...)",
  );
});

test("US-QG-02 the findings text is singular for one element and one screen; zero, unknown and a non-list keep their shape", () => {
  assert.equal(
    describeFile("a11y", JSON.stringify([at("x", "390x844", finding("keyboard", "reach", 1))])),
    "1 element (keyboard reach: 1 on 1 screen)",
  );
  assert.equal(describeFile("a11y", "[]"), "0");
  assert.equal(describeFile("a11y", JSON.stringify([at("c", "390x844")])), "0");
  assert.equal(describeFile("a11y", undefined), UNKNOWN);
  assert.equal(describeFile("a11y", "{}"), UNKNOWN);
});

test("US-QG-02 the 200 % text count is the number of screen and size pairs that fail, with its unit", () => {
  const pairs = [
    { screen: "today", size: "360x640@200%", failures: ["page 1.20"] },
    { screen: "today", size: "390x844", failures: [] },
    { screen: "wishlist", size: "360x640@200%", failures: ["cap"] },
  ];
  assert.equal(describeFile("one-screen", JSON.stringify(pairs)), "2 screen and size pairs");
  assert.equal(describeFile("one-screen", JSON.stringify([pairs[0]])), "1 screen and size pair");
  assert.equal(describeFile("one-screen", JSON.stringify([pairs[1]])), "0");
  assert.equal(describeFile("one-screen", undefined), UNKNOWN);
});

test("US-QG-02 a count for a script stays one number: count prints the elements, not the breakdown", () => {
  const dir = mkdtempSync(join(tmpdir(), "a11y-nightly-"));
  try {
    const file = join(dir, "results.json");
    writeFileSync(
      file,
      JSON.stringify([at("s1", "390x844", finding("keyboard", "focus-visible", 3))]),
    );
    assert.equal(main(["count", "a11y", file]), "3");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-02 the count of a folder: only the reduced-motion file is read, a missing one is unknown (forced colors and 200 % text are deferred, issue 3266)", () => {
  const files = {
    "one-screen.json": JSON.stringify([{ failures: ["x"] }]),
    "a11y-forced.json": JSON.stringify([]),
  };
  const read = (path) => files[path.split("/").pop()];
  assert.deepEqual(countsIn("/dir", read), { reducedMotion: UNKNOWN });
  files["a11y-reduced.json"] = JSON.stringify([]);
  assert.deepEqual(countsIn("/dir", read), { reducedMotion: "0" });
});

test("US-QG-02 the run day is the calendar day as YYYY-MM-DD", () => {
  assert.equal(dayOf(new Date(2026, 10, 28, 23, 30)), "2026-11-28");
  assert.equal(dayOf(new Date(2026, 0, 2, 0, 5)), "2026-01-02");
});

test("US-QG-02 the line of a run names the date, the link and the count with its unit", () => {
  assert.equal(
    runLine(run),
    "- 2026-11-28, [run](https://example.test/runs/1): reduced motion: 1 element (keyboard reach: 1 on 1 screen)",
  );
});

test("US-QG-02 the rolling issue: its body names the units and the findings note, then the first run; a later run is one line and the note", () => {
  const body = renderIssueBody(run);
  assert.match(body, /^# Accessibility warnings of the nightly run \(US-QG-02, issue 2666\)/);
  assert.match(body, /never fails a job and never blocks a release/);
  assert.match(body, /Units: an element is one node that a rule flags\./);
  assert.match(body, /two sizes \(390x844 and 1920x1080\)/);
  assert.match(body, /keyboard <check>/);
  assert.ok(body.includes(FINDINGS_NOTE));
  assert.doesNotMatch(body, /200 %/);
  assert.ok(body.trimEnd().endsWith(runLine(run)));
  assert.equal(renderComment(run), `${runLine(run)}\n\n${FINDINGS_NOTE}\n`);
});

test("US-QG-02 the findings note names the artifact that keeps the findings (issue 2688)", () => {
  assert.match(FINDINGS_NOTE, /`a11y-warning-results`/);
  assert.doesNotMatch(FINDINGS_NOTE, /one-screen/);
  assert.doesNotMatch(FINDINGS_NOTE, /a11y-forced/);
  assert.match(FINDINGS_NOTE, /a11y-reduced\.json/);
  assert.doesNotMatch(FINDINGS_NOTE, /not kept/);
  assert.doesNotMatch(FINDINGS_NOTE, /uploads no artifact/);
});

/** A fake gh: records each call, answers from `answers` (a function of the arguments) and fails for a listed error. */
function fakeGh(answers, failures = {}) {
  const calls = [];
  const gh = (args) => {
    calls.push(args);
    const key = args.slice(0, 2).join(" ");
    if (failures[key]) throw failures[key];
    return answers[key] ?? "";
  };
  return { gh, calls };
}

test("US-QG-02 the rolling issue is made once: with no open issue the body is written and the issue is created with both labels", () => {
  const dir = mkdtempSync(join(tmpdir(), "a11y-nightly-"));
  try {
    const { gh, calls } = fakeGh({
      "issue list": "[]",
      "issue create": "https://example.test/issues/9\n",
    });
    const files = { "one-screen.json": JSON.stringify([{ failures: ["x"] }]) };
    const out = publish({
      dir,
      runUrl: "https://example.test/runs/1",
      day: "2026-11-28",
      read: (path) => files[path.split("/").pop()],
      gh,
    });
    assert.match(out, /issue created https:\/\/example\.test\/issues\/9/);
    const create = calls.find((args) => args[0] === "issue" && args[1] === "create");
    assert.deepEqual(create.slice(0, 6), [
      "issue",
      "create",
      "--label",
      "a11y-nightly,report",
      "--title",
      "Accessibility warnings of the nightly run",
    ]);
    const body = readFileSync(join(dir, "body.md"), "utf8");
    assert.match(body, /: reduced motion: unknown/);
    assert.doesNotMatch(body, /forced colors/);
    assert.doesNotMatch(body, /200 %/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-02 a later run comments on the open rolling issue and creates none", () => {
  const dir = mkdtempSync(join(tmpdir(), "a11y-nightly-"));
  try {
    const { gh, calls } = fakeGh({ "issue list": JSON.stringify([{ number: 7 }]) });
    const out = publish({
      dir,
      runUrl: "https://example.test/runs/2",
      day: "2026-11-29",
      read: () => undefined,
      gh,
    });
    assert.match(out, /comment on #7/);
    assert.ok(
      calls.some((args) => args[0] === "issue" && args[1] === "comment" && args[2] === "7"),
    );
    assert.ok(!calls.some((args) => args[0] === "issue" && args[1] === "create"));
    assert.match(
      readFileSync(join(dir, "comment.md"), "utf8"),
      /^- 2026-11-29, \[run\]\(https:\/\/example\.test\/runs\/2\)/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-02 the label that already exists is no failure; another failure of the label call is shown, not hidden", () => {
  const dir = mkdtempSync(join(tmpdir(), "a11y-nightly-"));
  try {
    const exists = Object.assign(new Error("exit 1"), {
      stderr: "label a11y-nightly already exists",
    });
    const { gh } = fakeGh(
      { "issue list": JSON.stringify([{ number: 3 }]) },
      { "label create": exists },
    );
    assert.match(
      publish({ dir, runUrl: "u", day: "d", read: () => undefined, gh }),
      /comment on #3/,
    );
    const denied = Object.assign(new Error("exit 1"), { stderr: "HTTP 403" });
    const refused = fakeGh({}, { "label create": denied });
    assert.throws(
      () => publish({ dir, runUrl: "u", day: "d", read: () => undefined, gh: refused.gh }),
      (error) => error.stderr === "HTTP 403",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-02 the CLI: count prints the number of a results file, unknown for a missing one; publish needs WARN_DIR and RUN_URL", () => {
  assert.equal(main(["count", "a11y", "/no/such/results.json"]), UNKNOWN);
  assert.throws(() => main(["count", "nope", "x.json"]), /usage: count/);
  assert.throws(() => main(["publish"], {}), /WARN_DIR and RUN_URL must be set/);
  assert.throws(() => main(["render", "body"]), /usage: report\.mjs/);
  const dir = mkdtempSync(join(tmpdir(), "a11y-nightly-"));
  try {
    const { gh } = fakeGh({ "issue list": JSON.stringify([{ number: 5 }]) });
    const out = main(
      ["publish"],
      { WARN_DIR: dir, RUN_URL: "https://example.test/runs/3" },
      {
        gh,
        now: () => new Date("2026-11-30T02:00:00Z"),
      },
    );
    assert.match(out, /comment on #5/);
    assert.match(readFileSync(join(dir, "comment.md"), "utf8"), /^- 2026-11-30, /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
