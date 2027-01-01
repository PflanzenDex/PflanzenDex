// US-QG-02 (issue 2670): which paths a nightly fix may change. Gate files come from the same list the Claude Code
// hooks use (isGateFile); the fixer also never touches the workflows, the agent settings, its own code or secrets.
import { isGateFile } from "../../../../.claude/hooks/rules.mjs";

const FORBIDDEN = [
  /^\.github\//,
  /^\.claude\//,
  /^\.agents\//,
  /^app\/tools\/workflow\/nightly-fixer\//,
];
const SECRET = /(^|\/)\.env(\.|$)/;

/** The reason a path may not be changed by a fix, or null when it may. */
export function refusalFor(path) {
  if (typeof path !== "string" || path === "" || path.startsWith("/")) return "unsafe-path";
  if (path.split("/").some((part) => part === "" || part === "." || part === ".."))
    return "unsafe-path";
  if (isGateFile(path)) return "gate-file";
  if (FORBIDDEN.some((pattern) => pattern.test(path))) return "forbidden-path";
  if (SECRET.test(path)) return "secret-path";
  return null;
}

/** Checks a list of changed paths; every refused path comes back with its reason. */
export function checkPaths(paths) {
  const refused = paths
    .map((path) => ({ path, reason: refusalFor(path) }))
    .filter((row) => row.reason !== null);
  return { allowed: refused.length === 0, refused };
}
