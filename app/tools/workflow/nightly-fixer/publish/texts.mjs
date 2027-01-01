// US-QG-02 (issue 2670): the texts the publish job writes into issues, pull requests and commits. No command runs here.
import { markerLines } from "../jobs.mjs";
import { fence, neutralise } from "../markdown.mjs";

const FIX_MODEL = "claude-sonnet-5-6";

export const branchOf = (runId, job) => `fix/nightly-${runId}-${job}`;
export const subjectOf = (job) => `fix(qg): nightly ${job} failure on dev (US-QG-02)`;
export const titleOf = (runId, job) => `Nightly fixer: ${job} failed on dev (run ${runId})`;
const runUrl = (ctx) => `https://github.com/${ctx.repo}/actions/runs/${ctx.runId}`;

/** The body of an issue of the fixer; the two marker lines close it, and the reader finds it by them. */
export function issueBody(ctx, item, { note, reasons = [], diff = null, kind = null }) {
  const parts = [
    `The nightly run ${ctx.runId} on dev failed the job \`${item.job}\`. ${note}`,
    "",
    "## Cause",
    "",
    fence(neutralise(item.cause)),
    "",
    "## Log excerpt",
    "",
    fence(neutralise(item.logExcerpt || "(no log lines)")),
  ];
  if (reasons.length > 0) {
    parts.push(
      "",
      "## Why no pull request",
      "",
      ...reasons.map((reason) => `- ${neutralise(reason)}`),
    );
  }
  if (diff !== null) parts.push("", "## Proposed change (not applied)", "", fence(diff));
  parts.push("", "## Run", "", runUrl(ctx), "");
  if (kind) parts.push(`Nightly-fixer-kind: ${kind}`);
  parts.push(...markerLines(item.job, ctx.runId));
  return `${parts.join("\n")}\n`;
}

export function commitMessage(ctx, job) {
  return [
    subjectOf(job),
    "",
    `Nightly run ${ctx.runId} on dev failed the job ${job}; the nightly fixer proposed this change from the failed log.`,
    "",
    `Nightly-fixer-run: ${ctx.runId}`,
    `Implementer: ${FIX_MODEL}`,
    "",
  ].join("\n");
}

export function pullRequestBody(ctx, item, issue) {
  return [
    `Closes #${issue}`,
    "",
    "## What and why",
    "",
    `The nightly run ${ctx.runId} on dev failed the job \`${item.job}\`. The nightly fixer (${FIX_MODEL}) proposed this change from the failed log. The gates of this pull request check it; a human reviews and merges it. [skip-changelog]`,
    "",
    "Cause, from the fixer:",
    "",
    fence(neutralise(item.cause)),
    "",
    "## Test evidence",
    "",
    `The gates of this pull request (ci-status) are the evidence. Run: ${runUrl(ctx)}`,
    "",
    "## Lessons",
    "",
    "- Nightly fixer change → none (the gates of this pull request check it)",
    "",
    "## Definition of Done (FR-QG-10)",
    "",
    "- [ ] Checked by the reviewer: ci-status and the Definition of Done of FR-QG-10",
    "",
    "## AI involvement",
    "",
    `Written by the nightly fixer agent (${FIX_MODEL}, claude-code-action) from the failed log of run ${ctx.runId}.`,
    "",
  ].join("\n");
}

export function flakeComment(ctx, list) {
  return [
    `Nightly fixer, run ${ctx.runId}: the failed make target passed again on the same commit. No pull request, no rerun.`,
    "",
    list,
    "",
    `Run: ${runUrl(ctx)}`,
    "",
    `Nightly-fixer-run: ${ctx.runId}`,
    "",
  ].join("\n");
}

export function flakeIssueBody(ctx, list) {
  return [
    `The nightly run ${ctx.runId} on dev failed, and the failed make target passed again on the same commit. No pull request was made, and no open nightly issue was found to comment on.`,
    "",
    list,
    "",
    `Run: ${runUrl(ctx)}`,
    "",
    "Nightly-fixer-kind: flake",
    `Nightly-fixer-run: ${ctx.runId}`,
    "",
  ].join("\n");
}
