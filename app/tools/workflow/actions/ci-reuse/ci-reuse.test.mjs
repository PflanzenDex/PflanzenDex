import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decide, decideAll, isSuperseded, partsOf, resolve, runIdOf } from "./ci-reuse.mjs";

const run = (id, status, conclusion, completedAt = "2026-10-08T10:00:00Z") => ({
  details_url: `https://github.com/PflanzenDex/PflanzenDex/actions/runs/${id}/job/9`,
  status,
  conclusion,
  completed_at: completedAt,
});

test("US-QG-02: the run id comes from the details URL", () => {
  assert.equal(runIdOf(run(42, "completed", "success")), "42");
  assert.equal(runIdOf({ details_url: "https://example.org/x" }), null);
});

test("US-QG-02: a green job on the same commit is reused", () => {
  assert.equal(decide([run(1, "completed", "success")], 2), "success");
});

test("US-QG-02: nothing to reuse runs the job in full", () => {
  assert.equal(decide([], 2), "none");
});

test("US-QG-02: a failed latest run is never reused, an older green one does not help", () => {
  const runs = [
    run(1, "completed", "success", "2026-10-08T09:00:00Z"),
    run(3, "completed", "failure", "2026-10-08T10:00:00Z"),
  ];
  assert.equal(decide(runs, 4), "none");
});

test("US-QG-02: skipped and cancelled runs did no work and never count", () => {
  const runs = [
    run(1, "completed", "success", "2026-10-08T09:00:00Z"),
    run(3, "completed", "cancelled", "2026-10-08T10:00:00Z"),
    run(5, "completed", "skipped", "2026-10-08T11:00:00Z"),
  ];
  assert.equal(decide(runs, 6), "success");
  assert.equal(decide([run(3, "completed", "cancelled")], 6), "none");
});

test("US-QG-02: the current run's own (skipped or queued) job is left out", () => {
  assert.equal(decide([run(1, "completed", "success"), run(2, "queued", null)], 2), "success");
});

test("US-QG-02: another run still going means waiting", () => {
  assert.equal(decide([run(1, "in_progress", null)], 2), "pending");
});

test("US-QG-02: resolve waits for the running job and takes its result", async () => {
  const answers = [[run(1, "in_progress", null)], [run(1, "completed", "success")]];
  const sleeps = [];
  const state = await resolve(
    "app",
    { runId: 2 },
    { load: async () => answers.shift(), sleep: async (s) => sleeps.push(s) },
  );
  assert.equal(state, "success");
  assert.equal(sleeps.length, 1);
});

test("US-QG-02: resolve gives up after the wait and runs the job in full", async () => {
  const state = await resolve(
    "app",
    { runId: 2 },
    { load: async () => [run(1, "in_progress", null)], sleep: async () => {}, waitSeconds: 60 },
  );
  assert.equal(state, "none");
});

test("US-QG-02: an API error runs the job in full, nothing is assumed green", async () => {
  const state = await resolve(
    "app",
    { runId: 2 },
    {
      load: async () => {
        throw new Error("GitHub API 403");
      },
    },
  );
  assert.equal(state, "none");
});

const ENV = { repo: "PflanzenDex/PflanzenDex", sha: "a".repeat(40), prNumber: "7", token: "t" };
const headOf = (sha) => async () => sha;
const quiet = () => {};

test("US-QG-02 (issue 1608): the PR head on the commit the run tests is not superseded", async () => {
  assert.equal(await isSuperseded(ENV, { loadHead: headOf(ENV.sha) }), false);
});

test("US-QG-02 (issue 1608): a PR head that moved on supersedes the run", async () => {
  assert.equal(await isSuperseded(ENV, { loadHead: headOf("b".repeat(40)) }), true);
});

test("US-QG-02 (issue 1608): an API error or a missing head is not superseded, the jobs run in full", async () => {
  assert.equal(
    await isSuperseded(ENV, {
      loadHead: async () => {
        throw new Error("GitHub API 503");
      },
    }),
    false,
  );
  assert.equal(await isSuperseded(ENV, { loadHead: headOf(null) }), false);
});

test("US-QG-02 (issue 1608): a superseded run asks no job to wait and answers none for every job", async () => {
  const asked = [];
  const out = await decideAll(["app-gates", "lighthouse"], {
    superseded: async () => true,
    decideJob: async (name) => asked.push(name) && "success",
  });
  assert.deepEqual(out, {
    superseded: true,
    states: { "app-gates": "none", lighthouse: "none" },
  });
  assert.deepEqual(asked, []);
});

test("US-QG-02 (issue 1608): a push during a wait supersedes the run after it, so no result is used", async () => {
  const answers = [false, true];
  const out = await decideAll(["app-gates", "app-tests"], {
    superseded: async () => answers.shift() ?? true,
    decideJob: async () => "success",
  });
  assert.equal(out.superseded, true);
  assert.deepEqual(out.states, { "app-gates": "none", "app-tests": "none" });
});

test("US-QG-02 (issue 1608): a run that stays on its head reports each job's own state", async () => {
  const out = await decideAll(["app-gates", "app-tests"], {
    superseded: async () => false,
    decideJob: async (name) => (name === "app-gates" ? "success" : "none"),
  });
  assert.deepEqual(out, {
    superseded: false,
    states: { "app-gates": "success", "app-tests": "none" },
  });
});

test("US-QG-02 (issue 1608): the wait of a job is the same as before the superseded check existed", async () => {
  const state = await resolve(
    "app",
    { runId: 2 },
    { load: async () => [run(1, "completed", "success")], sleep: quiet },
  );
  assert.equal(state, "success");
});

test("US-QG-02 (issue 2861): no run did the job yet while an earlier run still goes means waiting", () => {
  assert.equal(decide([], 2, true), "pending");
  assert.equal(decide([run(1, "completed", "skipped")], 2, true), "pending");
  assert.equal(decide([run(1, "completed", "success")], 2, true), "success");
  assert.equal(decide([run(1, "completed", "failure")], 2, true), "none");
  assert.equal(decide([], 2, false), "none");
});

test("US-QG-02 (issue 2861): resolve waits for a job the earlier run has not started, then reuses it", async () => {
  const loads = [[], [], [run(1, "completed", "success")]];
  const going = [true, true];
  const sleeps = [];
  const state = await resolve(
    "results",
    { runId: 2 },
    {
      load: async () => loads.shift(),
      loadGoing: async () => going.shift(),
      sleep: async (s) => sleeps.push(s),
    },
  );
  assert.equal(state, "success");
  assert.equal(sleeps.length, 2);
});

test("US-QG-02 (issue 2861): an error in the run list answers none, the job runs in full", async () => {
  const state = await resolve(
    "results",
    { runId: 2 },
    {
      load: async () => [],
      loadGoing: async () => {
        throw new Error("GitHub API 503");
      },
      sleep: async () => {},
    },
  );
  assert.equal(state, "none");
});

test("US-QG-02 (issue 3300): an entry with values names the check run of every part", () => {
  assert.deepEqual(partsOf("results"), ["results", ["results"]]);
  assert.deepEqual(partsOf("app-ui:1,2"), ["app-ui", ["app-ui (1)", "app-ui (2)"]]);
});

// A part missing from JOBS would let a text edit reuse a job whose other part is red.
test("US-QG-02 (issue 3300): JOBS in ci.yml names every matrix value of the jobs it reuses", () => {
  const yml = readFileSync(
    new URL("../../../../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const entries = /make ci-reuse JOBS="([^"]+)"/.exec(yml)[1].split(" ");
  for (const [job, checks] of entries.map(partsOf)) {
    const body = yml.split(`\n  ${job}:\n`)[1].split(/\n {2}[a-z][a-z0-9-]*:\n/)[0];
    const values = /\n {6}matrix:\n {8}\w+: \[([^\]]+)\]/.exec(body)?.[1].split(", ");
    assert.equal(body.includes("matrix:"), Boolean(values), `${job}: unreadable matrix`);
    assert.deepEqual(checks, values ? values.map((value) => `${job} (${value})`) : [job], job);
  }
});

test("US-QG-02 (issue 2861): the jobs wait at the same time, not one after the other", async () => {
  const started = [];
  const release = [];
  const pending = decideAll(["a", "b", "c"], {
    superseded: async () => false,
    decideJob: (name) => {
      started.push(name);
      return new Promise((r) => release.push(() => r("success")));
    },
  });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(started, ["a", "b", "c"]);
  for (const r of release) r();
  assert.deepEqual((await pending).states, { a: "success", b: "success", c: "success" });
});
