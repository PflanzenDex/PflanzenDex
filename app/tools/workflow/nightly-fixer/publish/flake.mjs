// US-QG-02 (issue 2670): the flake path of the publish job. A job that passed again on the same commit gets one comment
// on the open nightly issue or, when there is none, one flake issue. Neither opens a pull request and nothing reruns.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hasLine } from "../jobs.mjs";
import { neutralise } from "../markdown.mjs";
import { commentsOf, createIssue, gh, rollingIssue } from "./github.mjs";
import { flakeComment, flakeIssueBody } from "./texts.mjs";

/** The flake rows of one run: a comment on the open nightly issue, or a flake issue when there is none. */
export async function publishFlakes(ctx, flakes, issues) {
  const list = flakes.map((item) => `- \`${item.job}\`: ${neutralise(item.cause)}`).join("\n");
  const rolling = await rollingIssue(ctx);
  if (rolling) return commentOnRolling(ctx, { flakes, list, rolling });
  const known = issues.some(
    (issue) =>
      hasLine(issue.body, "Nightly-fixer-kind: flake") &&
      hasLine(issue.body, `Nightly-fixer-run: ${ctx.runId}`),
  );
  if (known) return flakes.map((item) => ({ job: item.job, outcome: "flake", action: "skipped" }));
  return createFlakeIssue(ctx, { flakes, list });
}

/** One comment per run on the open nightly issue; a second publish of the same run adds none. */
async function commentOnRolling(ctx, { flakes, list, rolling }) {
  const comments = await commentsOf(ctx, rolling.number);
  const seen = comments.some((comment) => hasLine(comment.body, `Nightly-fixer-run: ${ctx.runId}`));
  if (!seen) {
    const file = join(ctx.scratch, "flake-comment.md");
    await writeFile(file, flakeComment(ctx, list));
    await gh(ctx, "comment", [
      "issue",
      "comment",
      String(rolling.number),
      "--repo",
      ctx.repo,
      "--body-file",
      file,
    ]);
  }
  return flakes.map((item) => ({
    job: item.job,
    outcome: "flake",
    action: seen ? "skipped" : "comment",
    issue: rolling.number,
  }));
}

async function createFlakeIssue(ctx, { flakes, list }) {
  const issue = await createIssue(ctx, {
    name: "flake",
    title: `Nightly fixer: flaky jobs on run ${ctx.runId}`,
    body: flakeIssueBody(ctx, list),
  });
  return flakes.map((item) => ({ job: item.job, outcome: "flake", action: "issue", issue }));
}
