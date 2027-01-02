// CI runs started by hand on the head of a pull request (US-DEV-13, issue 1768). `gh workflow run ci.yml` also runs e2e, which
// the PR does not require, so such a run is reported and not judged: it neither blocks the merge nor replaces a result of the
// PR's own runs. Only the workflow `CI` is meant: a dispatched CodeQL run repairs a missing analysis and stays judged.
import { runIdOf } from "../ci-reuse.mjs";

const AGGREGATES = new Set(["ci-status", "ci-status-dispatched"]);
const PASSED = new Set(["success", "skipped", "neutral"]);

/** The check runs and workflow runs to judge, and one entry per dispatched CI run: its id, its state and its jobs that did not pass. */
export function splitDispatched({ checkRuns, workflowRuns }) {
  const byHand = (w) => w.name === "CI" && w.event === "workflow_dispatch";
  const ids = new Set(workflowRuns.filter(byHand).map((w) => String(w.id)));
  const notPassed = (id) =>
    checkRuns
      .filter((c) => runIdOf(c) === id && c.status === "completed" && !PASSED.has(c.conclusion))
      .map((c) => c.name)
      .filter((name) => !AGGREGATES.has(name));
  return {
    checkRuns: checkRuns.filter((c) => !ids.has(runIdOf(c))),
    workflowRuns: workflowRuns.filter((w) => !byHand(w)),
    dispatched: workflowRuns.filter(byHand).map((w) => ({
      run: String(w.id),
      state: w.status === "completed" ? w.conclusion : w.status,
      jobs: notPassed(String(w.id)),
    })),
  };
}

/** One line per dispatched CI run of an assessment, for `make ci-wait`, `make merge` and `make gate-review`. */
export const dispatchedLines = (a) =>
  (a.dispatched ?? []).map(
    (d) =>
      `run ${d.run}, started by hand, reported, not judged: ${d.state}${d.jobs.length ? ` (${d.jobs.join(", ")})` : ""}`,
  );
