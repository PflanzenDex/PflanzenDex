// A web test that prints an unexpected console.error or console.warn fails (US-QG-07, issue 1629; owner decision
// 2026-12-23, E-30: real faults went unnoticed among 102 printed blocks). There is no exception list: a test that
// provokes a message on purpose replaces the method with a spy, asserts the message and restores it.

const LEVELS = ["error", "warn"];

/**
 * Wraps `target.error` and `target.warn` for one test file and registers the failing hooks. The wrapper is assigned, not
 * spied, so `vi.restoreAllMocks()` does not remove it: a test's own spy sits on top of it and restores back to it.
 * Output between two tests (a late timer) is reported by the next hook, so nothing is dropped.
 */
export function installConsoleGuard({ afterEach, afterAll, target = console }) {
  let seen = [];
  for (const level of LEVELS) {
    const print = target[level].bind(target);
    target[level] = (...args) => {
      seen.push(`console.${level}: ${String(args[0]).split("\n")[0]}`);
      print(...args);
    };
  }
  const fail = () => {
    if (seen.length === 0) return;
    const lines = seen.join("\n");
    seen = [];
    throw new Error(
      `Unexpected console output (issue 1629). Fix the cause, or spy, assert and restore it in the test:\n${lines}`,
    );
  };
  afterEach(fail);
  afterAll(fail);
}
