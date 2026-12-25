// US-QG-02 (issue 2289): the shard checks of job e2e are named `e2e (n)` (the job has no name of its own), so the CI verdict groups
// them under e2e as it does for every matrix job, and one red shard makes the job red.
import assert from "node:assert/strict";
import { test } from "node:test";
import { jobOf, resultOf, shardsOf } from "../actions/ci-reuse/verdict/ci-shards.mjs";

const run = (name, conclusion) => ({
  name,
  status: "completed",
  conclusion,
  app: { slug: "github-actions" },
  completed_at: "2026-12-25T10:00:00Z",
  details_url: "https://github.com/example/repo/actions/runs/1/job/2",
});

test("US-QG-02 the shard checks named e2e (n) belong to job e2e, and their verdict is green only when every shard is", () => {
  assert.equal(jobOf("e2e (1)"), "e2e");
  assert.equal(jobOf("e2e (3)"), "e2e");
  const green = [run("e2e (1)", "success"), run("e2e (2)", "success")];
  assert.equal(shardsOf(green, "e2e").length, 2);
  assert.equal(resultOf(shardsOf(green, "e2e"), "skipped").result, "success");
  const red = [run("e2e (1)", "success"), run("e2e (2)", "failure")];
  assert.equal(resultOf(shardsOf(red, "e2e"), "skipped").result, "failure");
});
