// US-QG-02 (issue 2670): the fix path of the publish job. A patch that passes the gate check becomes a branch on the
// commit of the failed run, one bug issue, one commit by the agent's bot identity and one pull request against dev.
// A patch that does not apply, or that touches a gate file, goes into an issue with its diff and no branch.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkPaths } from "../gate-check.mjs";
import { parsePatch } from "../patch.mjs";
import { BOT_EMAIL, createIssue, gh, git, PublishError, pushEnv } from "./github.mjs";
import { publishHeld, publishIssue } from "./issue.mjs";
import {
  branchOf,
  commitMessage,
  issueBody,
  pullRequestBody,
  subjectOf,
  titleOf,
} from "./texts.mjs";

const BASE = "dev";

const sameList = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

/** Applies the patch in the worktree and checks that git staged exactly the files the patch names. */
async function applyPatch(ctx, { worktree, patchFile, paths }) {
  await git(ctx, "apply", ["apply", patchFile], { cwd: worktree });
  await git(ctx, "add", ["add", "--", ...paths], { cwd: worktree });
  const listed = await git(ctx, "diff --cached", ["diff", "--cached", "--name-only"], {
    cwd: worktree,
  });
  const staged = listed.stdout.split("\n").filter(Boolean).sort();
  if (!sameList(staged, [...paths].sort())) {
    throw new PublishError(`the staged files differ from the patch: ${staged.join(", ")}`);
  }
}

/** The commit carries the bot identity; the push reads the token from the environment only. */
async function commitAndPush(ctx, { worktree, branch, job }) {
  const messageFile = join(ctx.scratch, `${job}-commit.txt`);
  await writeFile(messageFile, commitMessage(ctx, job));
  await git(
    ctx,
    "commit",
    ["-c", `user.name=${ctx.author}`, "-c", `user.email=${BOT_EMAIL}`, "commit", "-F", messageFile],
    { cwd: worktree },
  );
  await git(ctx, "push", ["push", "origin", `HEAD:refs/heads/${branch}`], {
    cwd: worktree,
    env: pushEnv(ctx.token),
  });
}

async function openPullRequest(ctx, item, { branch, issue }) {
  const bodyFile = join(ctx.scratch, `${item.job}-pr.md`);
  await writeFile(bodyFile, pullRequestBody(ctx, item, issue));
  const pr = await gh(ctx, "pr create", [
    "pr",
    "create",
    "--repo",
    ctx.repo,
    "--base",
    BASE,
    "--head",
    branch,
    "--title",
    subjectOf(item.job),
    "--body-file",
    bodyFile,
  ]);
  const number = /\/pull\/(\d+)/.exec(pr.stdout)?.[1];
  if (!number) throw new PublishError("pr create printed no pull request number");
  return { job: item.job, outcome: "fix", action: "pr", issue, pr: Number(number) };
}

/** A fix: the patch is checked in a worktree, then the issue, the commit, the push and the pull request follow. */
export async function publishFix(ctx, item) {
  const { job } = item;
  const patchText = await ctx.readPatch(item.patchPath);
  const patch = parsePatch(patchText);
  const paths = patch.files.map((file) => file.path);
  const gate = checkPaths(paths);
  const reasons = [...patch.problems, ...gate.refused.map((row) => `${row.path}: ${row.reason}`)];
  if (item.outcome === "gate" || reasons.length > 0)
    return publishHeld(ctx, item, patchText, reasons);

  const patchFile = join(ctx.scratch, `${job}.diff`);
  await writeFile(patchFile, patchText);
  const branch = branchOf(ctx.runId, job);
  const worktree = join(ctx.scratch, `wt-${job}`);
  await git(ctx, "worktree add", ["worktree", "add", "-b", branch, worktree, ctx.headSha], {
    cwd: ctx.workdir,
  });
  const check = await ctx.run("git", ["apply", "--check", patchFile], { cwd: worktree });
  if (check.code !== 0) {
    return publishIssue(ctx, item, {
      note: "The nightly fixer proposed a change, but it does not apply to the commit of the failed run.",
      reasons: [`the patch does not apply: ${String(check.stderr ?? "").trim()}`],
    });
  }
  await applyPatch(ctx, { worktree, patchFile, paths });
  const issue = await createIssue(ctx, {
    name: `${job}-fix`,
    title: titleOf(ctx.runId, job),
    body: issueBody(ctx, item, {
      note: "The nightly fixer opened a pull request for it; the pull request closes this issue when it merges.",
    }),
  });
  await commitAndPush(ctx, { worktree, branch, job });
  return openPullRequest(ctx, item, { branch, issue });
}
