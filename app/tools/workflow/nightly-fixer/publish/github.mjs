// US-QG-02 (issue 2670): the GitHub and git calls of the publish job. Each command goes through the injected
// `ctx.run(file, args, options)`. The token reaches gh and git only through the environment, never through argv.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isAppAuthor, loginOf } from "../jobs.mjs";
import { oneLine } from "../report.mjs";

// The issue CLI of the checkout this script runs from (head_sha, a dev commit). It is never read from a fixer worktree
// or from the patch, because the app token is in the environment of that process.
const ISSUE_CLI = fileURLToPath(new URL("../../actions/issue/issue-cli.mjs", import.meta.url));
const ROLLING_LABEL = "nightly";
export const BOT_EMAIL = "pflanzendex-agent[bot]@users.noreply.github.com";
// Local git (worktree, apply, add, commit, diff) gets an empty GH_TOKEN, so nothing local can read the app token.
// Only gh, the issue CLI and the push get it.
export const LOCAL_ENV = Object.freeze({ GH_TOKEN: "" });

/**
 * True when a comment's author is the fixer's bot. gh gives a comment's author without the "app/" form, so a person with
 * the same login would pass; all it could do is stop one flake comment. Issues and pull requests use isAppAuthor.
 */
export const isCommentBot = (ctx, author) => loginOf(author) === loginOf(ctx.author);

/**
 * A publish step that failed; the job goes red and names the step (P-10). The message can hold a path from the patch, so
 * it stays on one line: a line of its own that starts with `::` would be a workflow command.
 */
export class PublishError extends Error {
  constructor(message) {
    super(oneLine(message));
    this.name = "PublishError";
  }
}

const ghOptions = (ctx) => ({ cwd: ctx.workdir, env: { GH_TOKEN: ctx.token } });

/** Git reads the token from the environment as an HTTP header; nothing lands in argv or in the remote URL. */
export function pushEnv(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

/** Runs one command; a non-zero exit throws a PublishError that names the step (P-10). */
async function must(ctx, { step, file, args, options = {} }) {
  const result = await ctx.run(file, args, options);
  if (result.code !== 0) {
    throw new PublishError(
      `${step} failed (exit ${result.code}): ${String(result.stderr ?? "").trim()}`,
    );
  }
  return result;
}

/** One gh command, with the token of the run in its environment. */
export const gh = (ctx, step, args) =>
  must(ctx, { step, file: "gh", args, options: ghOptions(ctx) });

/** One git command with the empty token of LOCAL_ENV; only the push passes its own environment (with the token). */
export const git = (ctx, step, args, options = {}) =>
  must(ctx, {
    step,
    file: "git",
    args,
    options: { ...options, env: { ...LOCAL_ENV, ...options.env } },
  });

export async function listFixerIssues(ctx) {
  const result = await gh(ctx, "issue list", [
    "issue",
    "list",
    "--repo",
    ctx.repo,
    "--state",
    "all",
    "--limit",
    "1000",
    "--json",
    "number,title,body,author,state",
  ]);
  return JSON.parse(result.stdout).filter((issue) => isAppAuthor(issue.author, ctx.author));
}

export async function rollingIssue(ctx) {
  const result = await gh(ctx, "rolling issue list", [
    "issue",
    "list",
    "--repo",
    ctx.repo,
    "--state",
    "open",
    "--label",
    ROLLING_LABEL,
    "--limit",
    "5",
    "--json",
    "number,title,body,author,state",
  ]);
  return JSON.parse(result.stdout)[0] ?? null;
}

export async function commentsOf(ctx, number) {
  const result = await gh(ctx, "issue view", [
    "issue",
    "view",
    String(number),
    "--repo",
    ctx.repo,
    "--json",
    "comments",
  ]);
  return JSON.parse(result.stdout).comments ?? [];
}

/** True when a pull request of this repository, opened by the fixer's bot, exists for the branch (a fork's does not). */
export async function branchHasPr(ctx, branch) {
  const result = await gh(ctx, "pr list", [
    "pr",
    "list",
    "--repo",
    ctx.repo,
    "--head",
    branch,
    "--state",
    "all",
    "--json",
    "number,isCrossRepository,author",
  ]);
  return JSON.parse(result.stdout).some(
    (pr) => !pr.isCrossRepository && isAppAuthor(pr.author, ctx.author),
  );
}

/**
 * True when the branch already exists on the remote. A 404 means no; any other failure stops the publish, because a
 * missing branch taken for an absent one would be pushed over.
 */
export async function remoteBranchExists(ctx, branch) {
  const result = await ctx.run(
    "gh",
    ["api", `repos/${ctx.repo}/git/ref/heads/${branch}`],
    ghOptions(ctx),
  );
  if (result.code === 0) return true;
  const stderr = String(result.stderr ?? "");
  if (/Not Found|HTTP 404/.test(stderr)) return false;
  throw new PublishError(`branch check failed (exit ${result.code}): ${stderr.trim()}`);
}

/** Creates one bug issue through the issue CLI of this checkout and returns its number. */
export async function createIssue(ctx, { name, title, body }) {
  const file = join(ctx.scratch, `${name}.md`);
  await writeFile(file, body);
  const result = await must(ctx, {
    step: "issue create",
    file: "node",
    args: [
      ISSUE_CLI,
      "create",
      "--type",
      "bug",
      "--epic",
      "QG",
      "--priority",
      "P1",
      "--title",
      title,
      "--body-file",
      file,
    ],
    options: ghOptions(ctx),
  });
  const match = /Created #(\d+):/.exec(result.stdout);
  if (!match) throw new PublishError("issue create printed no issue number");
  return Number(match[1]);
}
