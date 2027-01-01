// US-QG-02 (issue 2670): the publish job. It reads the checked report of the fixer agent and turns each entry into
// one issue (gate, unfixed, does not apply), one pull request (fix) or one comment (flake). It never merges, never
// pushes to dev or main, never forces, and it creates nothing twice for the same run. The steps live in ./publish/.
//
// Every command goes through the injected `run(file, args, options)`; the CLI passes a real spawner with argument
// arrays (no shell), the tests pass a fake. The token reaches git and gh only through the environment.
import { DEFAULT_AUTHOR, hasLine } from "./jobs.mjs";
import { parseReport } from "./report.mjs";
import { branchHasPr, listFixerIssues, PublishError } from "./publish/github.mjs";
import { publishFlakes } from "./publish/flake.mjs";
import { publishFix } from "./publish/fix.mjs";
import { publishIssue } from "./publish/issue.mjs";
import { branchOf } from "./publish/texts.mjs";

export { PublishError };

/**
 * Publishes the checked report of one run. Returns one row per entry. Throws ReportError when the report is refused
 * and PublishError when a step fails; both happen before any write for a refused report.
 */
export async function publishRun(input) {
  const ctx = { author: DEFAULT_AUTHOR, log: () => {}, ...input };
  if (!/^\d+$/.test(ctx.runId)) throw new PublishError("the run id is not digits");
  if (!/^[0-9a-f]{40}$/.test(ctx.headSha))
    throw new PublishError("the head sha is not a full commit id");
  const report = parseReport(ctx.reportText, { runId: ctx.runId, jobs: ctx.jobs });
  const issues = await listFixerIssues(ctx);
  const results = [];
  for (const item of report.entries.filter((entry) => entry.outcome !== "flake")) {
    const known = issues.find(
      (issue) =>
        hasLine(issue.body, `Nightly-fixer-job: ${item.job}`) &&
        hasLine(issue.body, `Nightly-fixer-run: ${ctx.runId}`),
    );
    if (known) {
      results.push({
        job: item.job,
        outcome: item.outcome,
        action: "skipped",
        issue: known.number,
      });
      continue;
    }
    if (item.outcome === "fix" && (await branchHasPr(ctx, branchOf(ctx.runId, item.job)))) {
      results.push({ job: item.job, outcome: item.outcome, action: "skipped" });
      continue;
    }
    const row =
      item.outcome === "fix" || item.outcome === "gate"
        ? await publishFix(ctx, item)
        : await publishIssue(ctx, item, {
            note: "The nightly fixer found no fix for this failure.",
            reasons: [],
          });
    results.push(row);
    ctx.log(
      `${row.job}: ${row.outcome} ${row.action}${row.issue ? ` #${row.issue}` : ""}${row.pr ? ` PR #${row.pr}` : ""}`,
    );
  }
  const flakes = report.entries.filter((entry) => entry.outcome === "flake");
  if (flakes.length > 0) {
    const rows = await publishFlakes(ctx, flakes, issues);
    results.push(...rows);
    for (const row of rows) ctx.log(`${row.job}: flake ${row.action}`);
  }
  return { runId: ctx.runId, results };
}
