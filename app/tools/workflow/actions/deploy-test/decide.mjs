// TE-23 (#3219): decides whether the merge at GITHUB_SHA deploys the test environment; run by .github/workflows/deploy-test.yml on a
// push to dev with a GitHub token in GH_TOKEN. Usage: node decide.mjs  (env: GITHUB_REPOSITORY, GITHUB_SHA; GITHUB_OUTPUT and
// GITHUB_STEP_SUMMARY when run in Actions). Title and body are read from the API and never printed or passed to a shell (untrusted).
import { appendFileSync } from "node:fs";
import { json, realClient, restPages } from "../../claim/lib/claim-client.mjs";
import { isEntryPoint } from "../../../check/shared/entry-point.mjs";
import { decide, fragmentPathsToRead, landedPr, toChange } from "./deploy-test-lib.mjs";

const PR_FILE_LIMIT = 3000; // the pull request files API lists at most 3000 files

const required = (env, name) => {
  if (!env[name]) throw new Error(`${name} is not set`);
  return env[name];
};

/** The text of a file at one commit, through the contents API (base64 in the response). */
async function fileText(client, repo, path, sha) {
  const file = await json(client, ["api", `repos/${repo}/contents/${path}?ref=${sha}`]);
  return Buffer.from(file.content, "base64").toString("utf8");
}

/** The decision for one commit of dev, as { deploy, reason, pr } (pr is the number, or null when no pull request lands it). */
export async function decideCommit(client, repo, sha) {
  const pulls = await json(client, ["api", `repos/${repo}/commits/${sha}/pulls`]);
  const pr = landedPr(pulls, sha);
  if (!pr)
    return {
      deploy: false,
      pr: null,
      reason: "no merged pull request into dev lands this commit, so nothing is marked",
    };
  const changes = (
    await restPages(client, `repos/${repo}/pulls/${pr.number}/files`, PR_FILE_LIMIT)
  ).map(toChange);
  const texts = {};
  for (const path of fragmentPathsToRead(changes))
    texts[path] = await fileText(client, repo, path, sha);
  const verdict = decide({
    title: pr.title,
    body: pr.body ?? "",
    changes,
    readFile: (path) => texts[path],
  });
  return { ...verdict, pr: pr.number };
}

/** Writes the decision to the step outputs and the job summary; the title is not echoed (untrusted text). */
function report(env, result) {
  const line = `deploy=${result.deploy ? "yes" : "no"}`;
  console.log(`${line} (${result.reason}${result.pr ? `, pull request #${result.pr}` : ""})`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${line}\nreason=${result.reason}\n`);
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `### Test deploy decision\n\n- Deploy the test environment: **${result.deploy ? "yes" : "no"}**\n- Reason: ${result.reason}\n- Pull request: ${result.pr ? `#${result.pr}` : "none"}\n`,
    );
}

export async function main(env, client) {
  const result = await decideCommit(
    client,
    required(env, "GITHUB_REPOSITORY"),
    required(env, "GITHUB_SHA"),
  );
  report(env, result);
  return 0;
}

if (isEntryPoint(import.meta.url))
  process.exit(await main(process.env, realClient({ timeoutMs: 60_000 })));
