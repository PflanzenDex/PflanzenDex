// `pnpm run pin-tests` (US-QG-02, issue 1765): the tool tests that pin one file to another, so `make gates` sees a drift that
// only CI found before (for example the path filters of ci.yml against PATHS in ci-verdict.mjs). All tool tests take minutes
// on a laptop or the devbox; they stay in `make ci-tests-tools`.
import { spawnSync } from "node:child_process";
import { isEntryPoint } from "../../shared/entry-point.mjs";

/** The test files, relative to `app/`. */
export const PIN_TESTS = [
  "tools/workflow/actions/ci-reuse/ci-wait.test.mjs",
  "tools/workflow/actions/ci-reuse/ci-reuse.test.mjs",
  "tools/workflow/actions/ci-reuse/verdict/quarantine.test.mjs",
  "../.claude/hooks/rules.test.mjs",
];

/**
 * The environment without git's own variables. Git sets GIT_DIR for a hook, and pre-push runs the gates: with it, a test that
 * commits in a temporary repository would write into this one. NODE_TEST_CONTEXT would make a nested test run report nothing.
 */
export function pinTestEnv(env) {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !name.startsWith("GIT_") && name !== "NODE_TEST_CONTEXT",
    ),
  );
}

/** Runs the files and returns the exit code; a run that a signal ended counts as failed. */
export function runPinTests(files = PIN_TESTS, { env = process.env, stdio = "inherit" } = {}) {
  const run = spawnSync(process.execPath, ["--test", "--test-reporter=dot", ...files], {
    env: pinTestEnv(env),
    stdio,
  });
  if (run.error) throw run.error;
  return run.status ?? 1;
}

if (isEntryPoint(import.meta.url)) process.exitCode = runPinTests();
