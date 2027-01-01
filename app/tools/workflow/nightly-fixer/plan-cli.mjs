#!/usr/bin/env node
// US-QG-02 (issue 2670): the plan job of the nightly fixer. It reads one nightly run, its jobs and the open issues
// through the gh CLI (argument arrays, no shell), writes the plan to $GITHUB_OUTPUT and exits 1 when the run is refused.
//
//   node plan-cli.mjs --run-id <digits> --repo <owner/name> [--author <login>]
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { buildPlan, DEFAULT_AUTHOR } from "./jobs.mjs";

function gh(args) {
  const result = spawnSync("gh", args, {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(
      `gh ${args.slice(0, 2).join(" ")} failed (exit ${result.status}): ${String(result.stderr).trim()}`,
    );
  }
  return result.stdout;
}

function jsonLines(text) {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line));
}

export function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "run-id": { type: "string" },
      repo: { type: "string" },
      author: { type: "string", default: DEFAULT_AUTHOR },
    },
    strict: true,
  });
  if (!/^\d+$/.test(values["run-id"] ?? "") || !/^[\w.-]+\/[\w.-]+$/.test(values.repo ?? "")) {
    process.stderr.write(
      "usage: plan-cli.mjs --run-id <digits> --repo <owner/name> [--author <login>]\n",
    );
    return 2;
  }
  const { "run-id": runId, repo, author } = values;
  const run = JSON.parse(gh(["api", `repos/${repo}/actions/runs/${runId}`]));
  const jobs = jsonLines(
    gh([
      "api",
      "--paginate",
      `repos/${repo}/actions/runs/${runId}/jobs`,
      "--jq",
      ".jobs[] | {id, name, conclusion}",
    ]),
  );
  const openIssues = JSON.parse(
    gh([
      "issue",
      "list",
      "--repo",
      repo,
      "--state",
      "open",
      "--limit",
      "500",
      "--json",
      "number,body,author,state",
    ]),
  );
  const plan = buildPlan({ run, jobs, openIssues, repo, author });
  if (!plan.ok) {
    process.stderr.write(`the nightly run ${runId} is refused: ${plan.problems.join("; ")}\n`);
    return 1;
  }
  const output = [
    `run_id=${plan.runId}`,
    `head_sha=${plan.headSha}`,
    `jobs=${JSON.stringify(plan.fix)}`,
    `skipped=${JSON.stringify(plan.skipped)}`,
  ].join("\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${output}\n`);
  process.stdout.write(`${output}\nfailed jobs: ${plan.failed.join(", ") || "none"}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
