// TE-23 (#3219): the order of one deploy against the commit recorded on the host (FR-QG-14). Run by .github/workflows/deploy.yml inside
// the deploy lock, before any change on the host. Usage: node order.mjs  (env: GITHUB_REPOSITORY, TARGET_SHA, RECORDED_SHA (empty when
// nothing is recorded), AUTOMATIC ("yes" for a push run, "no" for a run by hand); GITHUB_OUTPUT when run in Actions).
// Outputs: skip=yes|no (an automatic run older than the deployed commit), migrate=yes|no (back up the database first).
import { appendFileSync } from "node:fs";
import { json, realClient } from "../../claim/lib/claim-client.mjs";
import { isEntryPoint } from "../../../check/shared/entry-point.mjs";
import { orderVerdict } from "./deploy-test-lib.mjs";

/** The verdict for one target commit: the compare API of recorded...target, and dev...recorded when a skip depends on it. */
export async function orderCommit(client, { repo, sha, recorded, automatic }) {
  if (!recorded)
    return orderVerdict({ recorded, sha, automatic, compare: null, recordedOnDev: false });
  const compare = await json(client, ["api", `repos/${repo}/compare/${recorded}...${sha}`]);
  // "behind" means sha is an ancestor of recorded; the skip applies only when recorded is on dev (AC 7: a branch deployed by hand
  // is replaced by the next marked merge of dev).
  let recordedOnDev = false;
  if (automatic && compare.status === "behind") {
    const onDev = await json(client, ["api", `repos/${repo}/compare/dev...${recorded}`]);
    recordedOnDev = onDev.status === "behind" || onDev.status === "identical";
  }
  return orderVerdict({ recorded, sha, automatic, compare, recordedOnDev });
}

function report(env, verdict) {
  const skip = `skip=${verdict.skip ? "yes" : "no"}`;
  const migrate = `migrate=${verdict.migrate ? "yes" : "no"}`;
  console.log(`${skip} ${migrate} (${verdict.reason})`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${skip}\n${migrate}\n`);
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `### Deploy order\n\n- Skip (older than the deployed commit): **${verdict.skip ? "yes" : "no"}**\n- Back up the database first: **${verdict.migrate ? "yes" : "no"}**\n- Reason: ${verdict.reason}\n`,
    );
}

const required = (env, name) => {
  if (!env[name]) throw new Error(`${name} is not set`);
  return env[name];
};

export async function main(env, client) {
  const verdict = await orderCommit(client, {
    repo: required(env, "GITHUB_REPOSITORY"),
    sha: required(env, "TARGET_SHA"),
    recorded: env.RECORDED_SHA ?? "",
    automatic: env.AUTOMATIC === "yes",
  });
  report(env, verdict);
  return 0;
}

if (isEntryPoint(import.meta.url))
  process.exit(await main(process.env, realClient({ timeoutMs: 60_000 })));
