#!/usr/bin/env node
// US-QG-02 (issue 2670): the publish job of the nightly fixer. It reads the fixer's report.json and its patches from the
// artifact directory and publishes them through the real git, gh and issue CLI. The app token is read from GH_TOKEN and
// reaches git and gh only through the environment. Exit 1 names the failed step; the job goes red (P-10).
//
//   node publish-cli.mjs --run-id <digits> --repo <owner/name> --head-sha <sha> --jobs '<json list>' \
//     --report-dir <dir> --scratch <dir> --workdir <checkout> [--author <login>]
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve, sep, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DEFAULT_AUTHOR, FIXABLE_JOBS } from "./jobs.mjs";
import { publishRun } from "./publish.mjs";
import { oneLine } from "./report.mjs";

/** Runs a command with an argument array, never through a shell; a spawn failure counts as exit 1. */
function run(file, args, options = {}) {
  return new Promise((done) => {
    execFile(
      file,
      args,
      { cwd: options.cwd, env: { ...process.env, ...options.env }, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        done({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

export async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "run-id": { type: "string" },
      repo: { type: "string" },
      "head-sha": { type: "string" },
      jobs: { type: "string" },
      "report-dir": { type: "string" },
      scratch: { type: "string" },
      workdir: { type: "string" },
      author: { type: "string", default: DEFAULT_AUTHOR },
    },
    strict: true,
  });
  const required = ["run-id", "repo", "head-sha", "jobs", "report-dir", "scratch", "workdir"];
  if (required.some((name) => !values[name])) {
    process.stderr.write(`usage: publish-cli.mjs --${required.join(" --")} [--author <login>]\n`);
    return 2;
  }
  if (!process.env.GH_TOKEN) {
    process.stderr.write("GH_TOKEN (the app token) is not set\n");
    return 1;
  }
  const jobs = JSON.parse(values.jobs);
  if (!Array.isArray(jobs) || jobs.some((job) => !FIXABLE_JOBS.includes(job))) {
    process.stderr.write("the job list holds a job outside the fixed vocabulary\n");
    return 1;
  }
  const reportDir = resolve(values["report-dir"]);
  const patchesDir = join(reportDir, "patches") + sep;
  const reportText = await readFile(join(reportDir, "report.json"), "utf8");
  mkdirSync(values.scratch, { recursive: true });
  const result = await publishRun({
    runId: values["run-id"],
    headSha: values["head-sha"],
    repo: values.repo,
    jobs,
    reportText,
    readPatch: async (relative) => {
      const full = resolve(reportDir, relative);
      if (!full.startsWith(patchesDir))
        throw new Error(`a patch path leaves the patches folder: ${relative}`);
      return readFile(full, "utf8");
    },
    run,
    scratch: resolve(values.scratch),
    workdir: resolve(values.workdir),
    token: process.env.GH_TOKEN,
    author: values.author,
    log: (line) => process.stdout.write(`${line}\n`),
  });
  process.stdout.write(`published run ${result.runId}: ${result.results.length} row(s)\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`publish failed: ${oneLine(error.message)}\n`);
      process.exitCode = 1;
    });
}
