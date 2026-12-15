// The pre-push scope of `make gates` (US-QG-01, issue 2919). With GATES_SCOPE=changed (the pre-push hook sets it), the
// steps `lint` and `format:check` check only the files that changed since the branch left origin/dev: committed,
// uncommitted and untracked files that still exist. The full run reads the whole app, and on the devbox it took most of
// the time of a push. `make gates` by hand and CI (CI is set) keep the full run. When the scope cannot be read, the full
// run applies and the output says why.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const SCOPE_ENV = "GATES_SCOPE";
export const SCOPE_CHANGED = "changed";

// Outside app/, format:check reads only these folders and extensions (the targets of the format:check script).
const FORMAT_OUTSIDE = /^(tools|\.claude)\/.+\.(ts|tsx|js|mjs|json|css|html|yml|yaml)$/;
const FORMAT_EXCLUDED = new Set([".claude/settings.local.json"]);

// Git in cwd, without the variables of an outer hook (a hook sets GIT_DIR and GIT_INDEX_FILE). Throws unless `strict`
// is false.
export function git(cwd, args, extra = {}, strict = true) {
  const dropped = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];
  const base = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !dropped.includes(name)),
  );
  const out = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...base, ...extra } });
  if (out.status !== 0 && strict) throw new Error(`git ${args.join(" ")}: ${out.stderr.trim()}`);
  return out.stdout.trim();
}

// Whether a run uses the changed-files scope: only when asked for, and never in CI.
export const wantsScope = (env) => env[SCOPE_ENV] === SCOPE_CHANGED && env.CI === undefined;

const split = (text) => text.split("\0").filter((name) => name !== "");

// The files that changed since the branch left origin/dev, relative to the top of the worktree, sorted: the working
// copy against the merge base (committed and uncommitted changes) plus the untracked files that are not ignored. A
// deleted file is left out. Throws when origin/dev or the merge base cannot be read.
export function changedFiles(top, run = git) {
  const base = run(top, ["merge-base", "origin/dev", "HEAD"]);
  const changed = split(run(top, ["diff", "--name-only", "-z", "--diff-filter=ACMRT", base]));
  const untracked = split(run(top, ["ls-files", "--others", "--exclude-standard", "-z"]));
  return [...new Set([...changed, ...untracked])]
    .filter((name) => fs.statSync(path.join(top, name), { throwIfNoEntry: false })?.isFile())
    .sort();
}

const inApp = (files) => files.filter((f) => f.startsWith("app/")).map((f) => f.slice(4));

// The arguments for `lint:files`: the changed files in app/, relative to app/. ESLint skips a file that its config
// ignores or does not match (--no-warn-ignored in the script).
export const lintTargets = (files) => inApp(files);

// The arguments for `format:files`: the changed files in app/, and the files under tools/ and .claude/ that the
// format:check script reads, relative to app/. Prettier skips ignored and unknown files (--ignore-unknown).
export function formatTargets(files) {
  const outside = files
    .filter((f) => FORMAT_OUTSIDE.test(f) && !FORMAT_EXCLUDED.has(f))
    .map((f) => `../${f}`);
  return [...inApp(files), ...outside];
}

const SCOPED = {
  lint: ["lint:files", lintTargets],
  "format:check": ["format:files", formatTargets],
};

// The steps with `lint` and `format:check` on `files` only. A step without a target passes at once and says so.
export function scopeSteps(steps, files) {
  return steps.map((step) => {
    const scoped = SCOPED[step.name];
    if (!scoped) return step;
    const [script, targetsOf] = scoped;
    const targets = targetsOf(files);
    if (targets.length === 0) {
      const note = `${step.name}: no changed file to check since origin/dev (pre-push scope)`;
      return { ...step, argv: [process.execPath, "-e", `console.log(${JSON.stringify(note)})`] };
    }
    return { ...step, argv: ["pnpm", "run", script, ...targets] };
  });
}

// The steps of a run and the line that says which scope applies. Without the scope the steps stay as they are and the
// line is null. A scope that cannot be read keeps the full steps.
export function stepsForScope(steps, { env, top, run = git }) {
  if (!wantsScope(env)) return { steps, line: null };
  let files;
  try {
    files = changedFiles(top, run);
  } catch (error) {
    const reason = String(error.message).split("\n")[0];
    return { steps, line: `gates: lint and format:check check everything (${reason})\n` };
  }
  return {
    steps: scopeSteps(steps, files),
    line: `gates: lint and format:check check the ${files.length} file(s) changed since origin/dev (pre-push scope; make gates checks everything)\n`,
  };
}

// The steps of a run of runGates. With the scope, `write` gets the line that names it. When the top of the worktree is
// unknown (the green record could not find it), the full steps apply and the line says so.
export function scopeForRun(steps, { env, top, run = git, write }) {
  if (!wantsScope(env)) return steps;
  if (top === undefined) {
    write("gates: lint and format:check check everything (the top of the worktree is unknown)\n");
    return steps;
  }
  const scope = stepsForScope(steps, { env, top, run });
  write(scope.line);
  return scope.steps;
}
