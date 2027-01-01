// US-QG-02 (issue 2670): the texts the publish job writes into issues, pull requests and commits. No command runs here.
import { markerLines } from "../jobs.mjs";
import { fence, neutralise } from "../markdown.mjs";

const FIX_MODEL = "claude-sonnet-5-6";
/** GitHub accepts 65,536 characters in an issue body; the publish job stays well under it (bytes, not characters). */
const BODY_LIMIT_BYTES = 60_000;
const REASON_LIMIT = 500;
/** A patch can name thousands of files, and each refused one is a reason; the issue shows the first ones and a count. */
const REASONS_SHOWN = 20;
const ARTIFACT = (runId) => `nightly-fixer-${runId}`;

export const branchOf = (runId, job) => `fix/nightly-${runId}-${job}`;
export const subjectOf = (job) => `fix(qg): nightly ${job} failure on dev (US-QG-02)`;
export const titleOf = (runId, job) => `Nightly fixer: ${job} failed on dev (run ${runId})`;
const runUrl = (ctx) => `https://github.com/${ctx.repo}/actions/runs/${ctx.runId}`;
const capped = (text, limit) => (text.length > limit ? `${text.slice(0, limit)}...` : text);

/** One issue body; `truncated` adds the note that the diff is cut and names the run artifact that holds the full patch. */
function renderIssue(ctx, item, { note, reasons, diff, kind, truncated }) {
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
    // The reasons hold paths and the agent's words: one fence keeps a link, a mention or a closing keyword inert.
    const lines = reasons
      .slice(0, REASONS_SHOWN)
      .map((reason) => neutralise(capped(reason, REASON_LIMIT)));
    if (reasons.length > REASONS_SHOWN) lines.push(`and ${reasons.length - REASONS_SHOWN} more`);
    parts.push("", "## Why no pull request", "", fence(lines.join("\n")));
  }
  if (diff !== null) {
    parts.push("", "## Proposed change (not applied)", "");
    if (truncated) {
      parts.push(
        `The diff is cut to fit the size of an issue. The full patch is in the run artifact \`${ARTIFACT(ctx.runId)}\` as \`patches/${item.job}.diff\`.`,
        "",
      );
    }
    parts.push(fence(diff));
  }
  parts.push("", "## Run", "", runUrl(ctx), "");
  if (kind) parts.push(`Nightly-fixer-kind: ${kind}`);
  parts.push(...markerLines(item.job, ctx.runId));
  return `${parts.join("\n")}\n`;
}

/** The largest prefix of the text for which the body built from it stays within the byte limit. */
function longestFitting(text, build) {
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (Buffer.byteLength(build(text.slice(0, middle))) <= BODY_LIMIT_BYTES) low = middle;
    else high = middle - 1;
  }
  return text.slice(0, low);
}

/**
 * The body of an issue of the fixer. The two marker lines close it, and the reader finds it by them. A held diff that
 * would push the body past the limit is cut; the other parts are kept whole.
 */
export function issueBody(ctx, item, { note, reasons = [], diff = null, kind = null }) {
  const options = { note, reasons, kind };
  const whole = renderIssue(ctx, item, { ...options, diff, truncated: false });
  if (diff === null || Buffer.byteLength(whole) <= BODY_LIMIT_BYTES) return whole;
  const cut = longestFitting(diff, (text) =>
    renderIssue(ctx, item, { ...options, diff: text, truncated: true }),
  );
  return renderIssue(ctx, item, { ...options, diff: cut, truncated: true });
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
    `The nightly run ${ctx.runId} on dev failed the job \`${item.job}\`. The nightly fixer (${FIX_MODEL}) proposed this change without supervision, from the text of the failed log. Whoever merges it reviews the diff first. The gates of this pull request check it. [skip-changelog]`,
    "",
    // The agent's words stay in the issue: the deploy and the migration number read markers such as `[deploy-test]` from
    // a pull request body, inside a fence too.
    `The cause and the log excerpt are in issue #${issue}.`,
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

/** The causes of the flaky jobs, one line each, inside one fence: the agent's words, neither a mention nor a link. */
function flakeList(flakes) {
  return fence(flakes.map((item) => `${item.job}: ${neutralise(item.cause)}`).join("\n"));
}

/** The comment on the open nightly issue. The cause is what the agent reports; the publish job does not check it. */
export function flakeComment(ctx, flakes) {
  return [
    `Nightly fixer, run ${ctx.runId}: the agent reports that the failed make target passed when it reran on the same commit. The publish job did not check this. No pull request, no rerun.`,
    "",
    flakeList(flakes),
    "",
    `Run: ${runUrl(ctx)}`,
    "",
    `Nightly-fixer-run: ${ctx.runId}`,
    "",
  ].join("\n");
}

export function flakeIssueBody(ctx, flakes) {
  return [
    `The nightly run ${ctx.runId} on dev failed. The agent reports that the failed make target passed when it reran on the same commit; the publish job did not check this. No pull request was made, and no open nightly issue was found to comment on.`,
    "",
    flakeList(flakes),
    "",
    `Run: ${runUrl(ctx)}`,
    "",
    "Nightly-fixer-kind: flake",
    `Nightly-fixer-run: ${ctx.runId}`,
    "",
  ].join("\n");
}
