// TE-23 (#3219, AC 6): one comment per issue named by the pull requests that are new on the test environment after a deploy. Run by
// the comment job of .github/workflows/deploy.yml after a deploy of dev succeeded. Usage: node comment.mjs  (env: GITHUB_REPOSITORY,
// DEPLOYED_SHA, PREVIOUS_SHA (empty when no deploy is recorded), APP_VERSION, and a token in GH_TOKEN; GITHUB_STEP_SUMMARY in Actions).
// Idempotent: a hidden marker with the deployed commit in the comment means a rerun posts nothing new for that commit.
import { appendFileSync } from "node:fs";
import { json, realClient, restList } from "../../claim/lib/claim-client.mjs";
import { isEntryPoint } from "../../../check/shared/entry-point.mjs";
import {
  COMPARE_COMMIT_LIMIT,
  commentMarker,
  commentText,
  issueNumbers,
  mergedIntoDev,
  reportedCommits,
} from "./deploy-test-lib.mjs";

const COMMENT_LIST_LIMIT = 1000;
/**
 * At most this many issues get a comment per deploy (a pull request that names many issues must not flood them). The rest are named
 * in the run summary and in a warning: they are left out on purpose, and the run says so (P-10).
 */
export const ISSUE_COMMENT_LIMIT = 20;

/** The commits a deploy reports, with whether the compare API cut the lists (more than 250 commits): the cut is said, not hidden. */
async function reportedFrom(client, repo, previous, deployed) {
  const since = await json(client, ["api", `repos/${repo}/compare/${previous}...${deployed}`]);
  const main = await json(client, ["api", `repos/${repo}/compare/main...${deployed}`]);
  return {
    shas: reportedCommits({
      deployed,
      since: since.commits.map((c) => c.sha),
      notInMain: main.commits.map((c) => c.sha),
    }),
    truncated:
      since.total_commits > since.commits.length || main.total_commits > main.commits.length,
  };
}

/** Map of issue number to the pull requests (numbers) that name it, over the merged pulls into dev of the given commits. */
async function issuesOf(client, repo, shas) {
  const issues = new Map();
  for (const sha of shas) {
    const pulls = mergedIntoDev(await json(client, ["api", `repos/${repo}/commits/${sha}/pulls`]));
    for (const pr of pulls)
      for (const issue of issueNumbers(pr.body ?? ""))
        issues.set(issue, [...(issues.get(issue) ?? []), pr.number]);
  }
  return issues;
}

/**
 * Posts one comment per issue of the deploy. Returns { posted, already, failed, truncated, commits }; a failed issue does not stop the
 * others, and the caller turns `failed` into a red run (P-10).
 */
export async function commentDeploy(client, { repo, deployed, previous, version, now }) {
  const reported = previous
    ? await reportedFrom(client, repo, previous, deployed)
    : { shas: [deployed], truncated: false };
  const issues = await issuesOf(client, repo, reported.shas);
  const all = [...issues.keys()].sort((a, b) => a - b);
  const result = {
    posted: [],
    already: [],
    failed: [],
    truncated: reported.truncated,
    commits: reported.shas.length,
    issues: all,
    left: all.slice(ISSUE_COMMENT_LIMIT),
  };
  const text = commentText({ now, version, sha: deployed });
  for (const issue of all.slice(0, ISSUE_COMMENT_LIMIT)) {
    try {
      const comments = await restList(
        client,
        `repos/${repo}/issues/${issue}/comments`,
        COMMENT_LIST_LIMIT,
      );
      if (comments.some((c) => c.body?.includes(commentMarker(deployed)))) {
        result.already.push(issue);
        continue;
      }
      await client.run("gh", [
        "api",
        "-X",
        "POST",
        `repos/${repo}/issues/${issue}/comments`,
        "-f",
        `body=${text}`,
      ]);
      result.posted.push(issue);
    } catch (error) {
      result.failed.push({ issue, message: error.message });
    }
  }
  return result;
}

function report(env, result) {
  const list = (numbers) => (numbers.length ? numbers.map((n) => `#${n}`).join(", ") : "none");
  const lines = [
    `Deployed commits reported: ${result.commits}${result.truncated ? " (the compare API cut the list at " + COMPARE_COMMIT_LIMIT + " commits: some may be missing)" : ""}`,
    `Commented: ${list(result.posted)}`,
    `Already commented for this commit: ${list(result.already)}`,
    `Failed: ${result.failed.length ? result.failed.map((f) => `#${f.issue} (${f.message})`).join(", ") : "none"}`,
  ];
  if (result.left.length) {
    const note = `Left out (limit ${ISSUE_COMMENT_LIMIT} comments per deploy; no comment for these issues): ${list(result.left)}`;
    lines.push(note);
    console.log(`::warning::${note}`);
  }
  console.log(lines.join("\n"));
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `### Test deploy comments\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`,
    );
}

const required = (env, name) => {
  if (!env[name]) throw new Error(`${name} is not set`);
  return env[name];
};

export async function main(env, client, now = new Date()) {
  const result = await commentDeploy(client, {
    repo: required(env, "GITHUB_REPOSITORY"),
    deployed: required(env, "DEPLOYED_SHA"),
    previous: env.PREVIOUS_SHA ?? "",
    version: required(env, "APP_VERSION"),
    now,
  });
  report(env, result);
  if (result.failed.length) {
    console.error(`comment failed for ${result.failed.map((f) => `#${f.issue}`).join(", ")}`);
    return 1;
  }
  return 0;
}

if (isEntryPoint(import.meta.url))
  process.exit(await main(process.env, realClient({ timeoutMs: 60_000 })));
