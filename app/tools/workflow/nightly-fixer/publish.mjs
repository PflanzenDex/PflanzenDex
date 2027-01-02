// US-QG-02 (issue 2670): the publish job. It reads the checked report of the fixer agent and turns each entry into
// one issue (gate, unfixed, does not apply), one pull request (fix) or one comment (flake). It never merges, never
// pushes to dev or main, never forces, and it creates nothing twice for the same run. The steps live in ./publish/.
//
// Every command goes through the injected `run(file, args, options)`; the CLI passes a real spawner with argument
// arrays (no shell), the tests pass a fake. The token reaches gh and the push only through the environment.
import { DEFAULT_AUTHOR } from "./jobs.mjs";
import { findToken, parseReport, ReportError } from "./report.mjs";
import { branchHasPr, listFixerIssues, PublishError } from "./publish/github.mjs";
import { publishFlakes } from "./publish/flake.mjs";
import { publishFix } from "./publish/fix.mjs";
import { publishIssue } from "./publish/issue.mjs";
import { branchOf } from "./publish/texts.mjs";

export { PublishError };

/**
 * Reads every patch of the report and refuses the run when one holds a credential shape. This runs before the first
 * write of the run, so a leaked token stops the whole publish, not one entry.
 */
async function readPatches(ctx, entries) {
  const texts = new Map();
  for (const entry of entries) {
    if (entry.patchPath) texts.set(entry.job, await ctx.readPatch(entry.patchPath));
  }
  for (const [job, text] of texts) {
    if (findToken(text)) {
      throw new ReportError(
        "token-found",
        `the patch of ${job} holds a credential shape; nothing was published`,
      );
    }
  }
  return texts;
}

/** One entry that is not a flake: a fix needs its pull request, the other outcomes need their issue. */
async function publishEntry(ctx, item, patchText) {
  if (item.outcome === "fix") {
    if (await branchHasPr(ctx, branchOf(ctx.runId, item.job))) {
      return { job: item.job, outcome: item.outcome, action: "skipped" };
    }
    return publishFix(ctx, item, patchText);
  }
  if (item.outcome === "gate") return publishFix(ctx, item, patchText);
  return publishIssue(ctx, item, {
    note: "The nightly fixer found no fix for this failure.",
    reasons: [],
  });
}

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
  const patches = await readPatches(ctx, report.entries);
  ctx.issues = await listFixerIssues(ctx);
  const results = [];
  for (const item of report.entries.filter((entry) => entry.outcome !== "flake")) {
    const row = await publishEntry(ctx, item, patches.get(item.job));
    results.push(row);
    ctx.log(
      `${row.job}: ${row.outcome} ${row.action}${row.issue ? ` #${row.issue}` : ""}${row.pr ? ` PR #${row.pr}` : ""}`,
    );
  }
  const flakes = report.entries.filter((entry) => entry.outcome === "flake");
  if (flakes.length > 0) {
    const rows = await publishFlakes(ctx, flakes, ctx.issues);
    results.push(...rows);
    for (const row of rows) ctx.log(`${row.job}: flake ${row.action}`);
  }
  return { runId: ctx.runId, results };
}
