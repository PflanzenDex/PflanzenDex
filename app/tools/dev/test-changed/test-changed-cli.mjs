#!/usr/bin/env node
// US-QG-02, issue 3313: `make test-changed`, a partial run of the unit and database tests. It asks git which files the branch
// changes against origin/dev (the merge base, plus the untracked files), decides with test-changed-lib.mjs which package runs in
// full, which runs only the tests that the changes affect (Vitest --changed), and which not at all, then starts the runs one after
// another (api and db share one test database). It is a quick check on the way, not a gate: make test and CI decide.
// Usage: node test-changed-cli.mjs (no arguments; make test-changed runs it from the repository root).
// Exit 0 nothing failed (or nothing to run), 1 a run failed, 2 git or origin/dev is not usable, nothing was run.
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { isEntryPoint } from "../../check/shared/entry-point.mjs";
import { BASE, parseChanges, plan, vitestArgs } from "./test-changed-lib.mjs";

const SHOWN = 5; // changed files named on one package line

function git(cwd, args) {
  const out = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return {
    ok: out.status === 0,
    text: out.stdout ?? "",
    error: (out.stderr || out.error?.message || "").trim(),
  };
}

function inherit(cmd, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: "inherit" });
    child.on("error", (error) => {
      console.error(`test-changed: ${cmd} did not start: ${error.message}`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

function refuse(message) {
  console.error(`test-changed: ${message}`);
  return 2;
}

function describe(pkg) {
  if (pkg.mode === "skip") return `${pkg.name}: not run, no change reaches it`;
  if (pkg.mode === "full") {
    const more = pkg.reasons.length > 1 ? ` (and ${pkg.reasons.length - 1} more reason)` : "";
    return `${pkg.name}: full run, ${pkg.reasons[0]}${more}`;
  }
  const shown = pkg.files.slice(0, SHOWN).join(", ");
  const own = pkg.files.length
    ? `${shown}${pkg.files.length > SHOWN ? `, and ${pkg.files.length - SHOWN} more` : ""}`
    : "no changed file of its own";
  const upstream = pkg.upstream.length ? `; changed upstream: ${pkg.upstream.join(", ")}` : "";
  return `${pkg.name}: affected tests only (${own}${upstream})`;
}

/** The merge base with origin/dev and the changes against it, or `error` when git cannot say (the caller refuses with exit 2). */
function changesAgainstBase(root) {
  if (!git(root, ["rev-parse", "--verify", "--quiet", `${BASE}^{commit}`]).ok)
    return { error: `${BASE} is missing: run git fetch origin dev, then make test-changed again` };
  const merge = git(root, ["merge-base", BASE, "HEAD"]);
  if (!merge.ok) return { error: `no merge base of ${BASE} and HEAD: ${merge.error}` };
  const base = merge.text.trim();
  const diff = git(root, ["diff", "--no-renames", "--name-status", "-z", base]);
  if (!diff.ok) return { error: `git diff failed: ${diff.error}` };
  const untracked = git(root, ["ls-files", "--others", "--exclude-standard", "-z"]);
  if (!untracked.ok) return { error: `git ls-files failed: ${untracked.error}` };
  return { base, changes: parseChanges(diff.text, untracked.text) };
}

function printPlan(result, base) {
  console.log(
    `test-changed: PARTIAL RUN against ${BASE} (merge base ${base.slice(0, 9)}). It runs only the tests that the changes affect; make test or CI decides.`,
  );
  for (const pkg of result.packages) console.log(`  ${describe(pkg)}`);
  if (result.toolNote)
    console.log(
      "test-changed: tool files changed; their tests are not part of this run: run make test-files for them.",
    );
}

/** Starts the Vitest run of each package that the plan launches, one after another; returns the names that ran and the failures. */
async function runPackages(result, root) {
  const failed = [];
  const ran = result.packages.filter((pkg) => pkg.mode !== "skip");
  for (const pkg of ran) {
    const label = pkg.mode === "partial" ? "vitest run --changed" : "vitest run";
    console.log(`test-changed: ${pkg.name} (${pkg.mode}): ${label}`);
    const code = await inherit("pnpm", vitestArgs(pkg.mode), join(root, "app/packages", pkg.name));
    if (code !== 0) failed.push(`${pkg.name} (exit ${code})`);
  }
  return { ran: ran.map((pkg) => pkg.name), failed };
}

async function main() {
  if (process.argv.length > 2) return refuse("takes no arguments: run make test-changed");
  const top = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  if (!top.ok) return refuse(`not inside a git worktree: ${top.error}`);
  const root = top.text.trim();
  const facts = changesAgainstBase(root);
  if (facts.error) return refuse(facts.error);
  const result = plan(facts.changes);
  printPlan(result, facts.base);
  if (result.nothingToRun) {
    console.log(
      `test-changed: nothing to run: no change against ${BASE} reaches the tests of core, api, db or web.`,
    );
    return 0;
  }
  if (result.dbNeeded && !process.env.CI) {
    const db = await inherit("make", ["db-up"], root);
    if (db !== 0)
      return refuse(`make db-up failed (exit ${db}): the api and db tests need the test database`);
  }
  const { ran, failed } = await runPackages(result, root);
  const summary = ran.join(", ");
  if (failed.length) {
    console.error(`test-changed: failed: ${failed.join(", ")}; ran: ${summary}`);
    return 1;
  }
  console.log(`test-changed: passed: ${summary}`);
  return 0;
}

if (isEntryPoint(import.meta.url)) process.exitCode = await main();
