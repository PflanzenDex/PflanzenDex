// US-QG-02 (issue 2670): the fix path of the publish job. A patch that passes the gate check becomes a branch on the
// commit of the failed run, one commit by the agent's bot identity and one pull request against dev. The order is
// push, then issue, then pull request, so a rerun finds what exists and adds only what is missing. A patch that does
// not apply, or that touches a gate file, goes into an issue with its diff and no branch.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkPaths } from "../gate-check.mjs";
import { parsePatch } from "../patch.mjs";
import {
  BOT_EMAIL,
  createIssue,
  gh,
  git,
  LOCAL_ENV,
  PublishError,
  pushEnv,
  remoteBranchExists,
} from "./github.mjs";
import { knownIssue, publishHeld, publishIssue } from "./issue.mjs";
import {
  branchOf,
  commitMessage,
  issueBody,
  pullRequestBody,
  subjectOf,
  titleOf,
} from "./texts.mjs";
import { stagedProblems, statusProblems } from "./verify.mjs";

const BASE = "dev";

/**
 * Applies the patch in the worktree, then checks what git made of it: the status of the worktree must name only the
 * patch's files, and the index must hold exactly those files as plain adds, modifies or deletes.
 */
async function applyPatch(ctx, { worktree, patchFile, paths }) {
  const here = { cwd: worktree };
  await git(ctx, "apply", ["apply", patchFile], here);
  const status = await git(
    ctx,
    "status",
    ["status", "--porcelain", "-z", "--untracked-files=all", "--ignored=matching"],
    here,
  );
  const wrong = statusProblems(status.stdout, paths);
  if (wrong.length > 0)
    throw new PublishError(`the worktree files differ from the patch: ${wrong.join("; ")}`);
  await git(ctx, "add", ["add", "--", ...paths], here);
  const raw = await git(
    ctx,
    "diff --cached",
    ["diff", "--cached", "--raw", "-z", "--no-renames"],
    here,
  );
  const staged = stagedProblems(raw.stdout, paths);
  if (staged.length > 0) {
    throw new PublishError(`the staged files differ from the patch: ${staged.join("; ")}`);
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
    env: { ...pushEnv(ctx.token), GH_TOKEN: ctx.token },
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

/**
 * Makes the branch on the commit of the failed run. Returns null when the branch is pushed, or the reason the patch
 * does not apply (then nothing is pushed). A failed check of the worktree stops the publish with a PublishError.
 */
async function commitFix(ctx, item, { branch, patchText, paths }) {
  const { job } = item;
  const patchFile = join(ctx.scratch, `${job}.diff`);
  await writeFile(patchFile, patchText);
  const worktree = join(ctx.scratch, `wt-${job}`);
  await git(ctx, "worktree add", ["worktree", "add", "-b", branch, worktree, ctx.headSha], {
    cwd: ctx.workdir,
  });
  const check = await ctx.run("git", ["apply", "--check", patchFile], {
    cwd: worktree,
    env: LOCAL_ENV,
  });
  if (check.code !== 0) return `the patch does not apply: ${String(check.stderr ?? "").trim()}`;
  await applyPatch(ctx, { worktree, patchFile, paths });
  await commitAndPush(ctx, { worktree, branch, job });
  return null;
}

/** A fix: the branch, then the issue (reused when the run has one), then the pull request against dev. */
export async function publishFix(ctx, item, patchText) {
  const { job } = item;
  const patch = parsePatch(patchText);
  const paths = patch.files.map((file) => file.path);
  const gate = checkPaths(paths);
  const reasons = [...patch.problems, ...gate.refused.map((row) => `${row.path}: ${row.reason}`)];
  if (item.outcome === "gate" || reasons.length > 0) {
    return publishHeld(ctx, item, patchText, reasons);
  }
  const branch = branchOf(ctx.runId, job);
  if (!(await remoteBranchExists(ctx, branch))) {
    const refusal = await commitFix(ctx, item, { branch, patchText, paths });
    if (refusal) {
      return publishIssue(ctx, item, {
        note: "The nightly fixer proposed a change, but it does not apply to the commit of the failed run.",
        reasons: [refusal],
      });
    }
  }
  const known = knownIssue(ctx.issues ?? [], job, ctx.runId);
  const issue =
    known?.number ??
    (await createIssue(ctx, {
      name: `${job}-fix`,
      title: titleOf(ctx.runId, job),
      body: issueBody(ctx, item, {
        note: "The nightly fixer opened a pull request for it; the pull request closes this issue when it merges.",
      }),
    }));
  return openPullRequest(ctx, item, { branch, issue });
}
