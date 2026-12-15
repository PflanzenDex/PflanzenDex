import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  changedFiles,
  formatTargets,
  lintTargets,
  scopeSteps,
  stepsForScope,
  wantsScope,
} from "./changed-scope.mjs";

const STEPS = [
  { name: "lint", argv: ["pnpm", "run", "lint"] },
  { name: "typecheck", argv: ["pnpm", "run", "typecheck"] },
  { name: "format:check", argv: ["pnpm", "run", "format:check"] },
];
const argvOf = (steps, name) => steps.find((s) => s.name === name).argv;

describe("US-QG-01 pre-push scope (issue 2919)", () => {
  it("US-QG-01: only GATES_SCOPE=changed outside CI asks for the scope", () => {
    assert.equal(wantsScope({ GATES_SCOPE: "changed" }), true);
    assert.equal(wantsScope({}), false);
    assert.equal(wantsScope({ GATES_SCOPE: "all" }), false);
    assert.equal(wantsScope({ GATES_SCOPE: "changed", CI: "true" }), false);
  });

  it("US-QG-01: lint gets the app files relative to app/, format:check also the tools/ and .claude/ files it reads", () => {
    const files = [
      ".claude/hooks/rules.mjs",
      ".claude/settings.local.json",
      ".githooks/pre-push",
      "Makefile",
      "app/packages/core/src/a.ts",
      "app/README.md",
      "docs/guide.md",
      "tools/lint/x.mjs",
      "tools/notes.txt",
    ];
    assert.deepEqual(lintTargets(files), ["packages/core/src/a.ts", "README.md"]);
    assert.deepEqual(formatTargets(files), [
      "packages/core/src/a.ts",
      "README.md",
      "../.claude/hooks/rules.mjs",
      "../tools/lint/x.mjs",
    ]);
  });

  it("US-QG-01: lint and format:check run their file scripts on the targets, the other steps stay unchanged", () => {
    const steps = scopeSteps(STEPS, ["app/a.ts", "tools/b.mjs"]);
    assert.deepEqual(argvOf(steps, "lint"), ["pnpm", "run", "lint:files", "a.ts"]);
    assert.deepEqual(argvOf(steps, "format:check"), [
      "pnpm",
      "run",
      "format:files",
      "a.ts",
      "../tools/b.mjs",
    ]);
    assert.equal(steps[1], STEPS[1]);
  });

  it("US-QG-01: a step without a target passes at once and says so", () => {
    const steps = scopeSteps(STEPS, ["docs/guide.md"]);
    for (const name of ["lint", "format:check"]) {
      const argv = argvOf(steps, name);
      assert.equal(argv[0], process.execPath);
      const out = spawnSync(argv[0], argv.slice(1), { encoding: "utf8" });
      assert.equal(out.status, 0);
      assert.ok(out.stdout.startsWith(`${name}: no changed file to check since origin/dev`));
    }
  });

  it("US-QG-01: without the scope the steps stay as they are and no line is written", () => {
    const run = () => assert.fail("git must not run");
    const ci = stepsForScope(STEPS, { env: { GATES_SCOPE: "changed", CI: "1" }, top: "/x", run });
    assert.deepEqual(ci, { steps: STEPS, line: null });
    assert.deepEqual(stepsForScope(STEPS, { env: {}, top: "/x", run }), {
      steps: STEPS,
      line: null,
    });
  });

  it("US-QG-01: a scope that cannot be read keeps the full steps and says why", () => {
    const run = () => {
      throw new Error("git merge-base origin/dev HEAD: fatal: no merge base\nmore");
    };
    const scope = stepsForScope(STEPS, { env: { GATES_SCOPE: "changed" }, top: "/x", run });
    assert.equal(scope.steps, STEPS);
    assert.equal(
      scope.line,
      "gates: lint and format:check check everything (git merge-base origin/dev HEAD: fatal: no merge base)\n",
    );
  });
});

// Real git in a temporary repository: dev is origin/dev, the branch commits, edits and adds files.
const GIT_FREE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);
function gitIn(cwd, args) {
  const config = ["-c", "user.name=test", "-c", "user.email=test@example.invalid"];
  const out = spawnSync("git", [...config, "-c", "commit.gpgsign=false", ...args], {
    cwd,
    env: GIT_FREE_ENV,
    encoding: "utf8",
  });
  assert.equal(out.status, 0, `git ${args.join(" ")}: ${out.stderr}`);
  return out.stdout.trim();
}
const put = (dir, name, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
};

describe("US-QG-01 changed files since origin/dev (issue 2919)", () => {
  it("US-QG-01: committed, uncommitted and untracked changes count; deleted, ignored and unchanged files do not", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gates-scope-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    gitIn(dir, ["init", "-q", "-b", "dev"]);
    put(dir, ".gitignore", "ignored/\n");
    for (const name of ["app/same.ts", "app/committed.ts", "app/edited.ts", "app/gone.ts"])
      put(dir, name, "x\n");
    gitIn(dir, ["add", "-A"]);
    gitIn(dir, ["commit", "-q", "-m", "init"]);
    gitIn(dir, ["update-ref", "refs/remotes/origin/dev", "HEAD"]);
    gitIn(dir, ["switch", "-q", "-c", "topic"]);
    put(dir, "app/committed.ts", "y\n");
    gitIn(dir, ["commit", "-q", "-am", "change"]);
    // origin/dev moves on: its new files are no change of this branch.
    gitIn(dir, ["switch", "-q", "dev"]);
    put(dir, "app/dev-only.ts", "d\n");
    gitIn(dir, ["add", "-A"]);
    gitIn(dir, ["commit", "-q", "-m", "dev"]);
    gitIn(dir, ["update-ref", "refs/remotes/origin/dev", "HEAD"]);
    gitIn(dir, ["switch", "-q", "topic"]);
    put(dir, "app/edited.ts", "y\n");
    put(dir, "tools/new file.mjs", "n\n");
    put(dir, "ignored/skip.ts", "n\n");
    fs.rmSync(path.join(dir, "app/gone.ts"));
    assert.deepEqual(changedFiles(dir), [
      "app/committed.ts",
      "app/edited.ts",
      "tools/new file.mjs",
    ]);
  });

  it("US-QG-01: a repository without origin/dev throws, so the full run applies", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gates-scope-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    gitIn(dir, ["init", "-q", "-b", "dev"]);
    put(dir, "a.ts", "x\n");
    gitIn(dir, ["add", "-A"]);
    gitIn(dir, ["commit", "-q", "-m", "init"]);
    assert.throws(() => changedFiles(dir), /merge-base/);
  });
});
