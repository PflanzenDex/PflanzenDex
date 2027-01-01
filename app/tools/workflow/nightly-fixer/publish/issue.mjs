// US-QG-02 (issue 2670): the issue rows of the publish job. An entry that opens an issue instead of a pull request.
import { createIssue } from "./github.mjs";
import { issueBody, titleOf } from "./texts.mjs";

/** One bug issue for one entry: the cause, the log excerpt and the reasons, closed by the two marker lines. */
export async function publishIssue(ctx, item, options) {
  const issue = await createIssue(ctx, {
    name: `${item.job}-${item.outcome}`,
    title: titleOf(ctx.runId, item.job),
    body: issueBody(ctx, item, options),
  });
  return { job: item.job, outcome: item.outcome, action: "issue", issue };
}

/** A change that touches a gate file, or that the agent marked as one: the diff goes into the issue, no branch. */
export function publishHeld(ctx, item, patchText, reasons) {
  return publishIssue(ctx, item, {
    note: "The fix was not opened as a pull request: it touches files the nightly fixer may not change.",
    reasons: reasons.length > 0 ? reasons : ["the agent marked the change as a gate file"],
    diff: patchText,
  });
}
