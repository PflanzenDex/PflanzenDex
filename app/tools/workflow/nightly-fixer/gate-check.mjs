// US-QG-02 (issue 2670): which paths a nightly fix may change. Gate files come from the same list the Claude Code
// hooks use (isGateFile); the fixer also never touches the workflows, the agent settings, the CI and publish tools,
// the package manifests or secrets. The comparison ignores case, because a case-insensitive checkout (macOS, Windows)
// would map MAKEFILE onto Makefile.
import { isGateFile } from "../../../../.claude/hooks/rules.mjs";

const FORBIDDEN = [
  // The workflows, and every tool of the workflow folder: the fixer's own code, the claim and issue tools, the CI reuse.
  /^\.github\//,
  /^app\/tools\/workflow\//,
  // Dependency manifests and the lock file: a bump changes what runs in every job. Every package's manifest is held,
  // not only the root one.
  /^app\/package\.json$/,
  /^app\/pnpm-workspace\.yaml$/,
  /^app\/pnpm-lock\.yaml$/,
  /^app\/packages\/[^/]+\/package\.json$/,
  // Build and e2e configs: a fix there can make a red job report green, or change what is installed.
  /^app\/packages\/web\/vite\.config\.ts$/,
  /^app\/packages\/e2e\/playwright\.config\.ts$/,
  // The agent's settings, skills and instruction files at any depth. A nested CLAUDE.md or AGENTS.md is no gate file,
  // but the agent reads it as instructions, so the fixer may not change it either.
  /(^|\/)\.claude\//,
  /(^|\/)\.agents\//,
  /(^|\/)(claude|agents)(\.local)?\.md$/,
];
const SECRET = /(^|\/)\.env(\.|$)/;
// Config files that change how git, pnpm or the agent behave: refused in every folder.
const CONFIG_NAMES = new Set([
  ".gitattributes",
  ".gitmodules",
  ".lfsconfig",
  ".npmrc",
  ".pnpmfile.cjs",
  ".pnpmfile.mjs",
  ".mcp.json",
]);
// Root gate files whose names have capital letters; the check compares them in lower case.
const CAPITAL_GATES = ["Makefile", "AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md"];

function isGate(path) {
  const lower = path.toLowerCase();
  return (
    isGateFile(path) ||
    isGateFile(lower) ||
    CAPITAL_GATES.some((name) => name.toLowerCase() === lower)
  );
}

/** The reason a path may not be changed by a fix, or null when it may. */
export function refusalFor(path) {
  if (typeof path !== "string" || path === "" || path.startsWith("/")) return "unsafe-path";
  if (path.split("/").some((part) => part === "" || part === "." || part === ".."))
    return "unsafe-path";
  if (isGate(path)) return "gate-file";
  const lower = path.toLowerCase();
  if (FORBIDDEN.some((pattern) => pattern.test(lower)) || CONFIG_NAMES.has(lower.split("/").pop()))
    return "forbidden-path";
  if (SECRET.test(lower)) return "secret-path";
  return null;
}

/** Checks a list of changed paths; every refused path comes back with its reason. */
export function checkPaths(paths) {
  const refused = paths
    .map((path) => ({ path, reason: refusalFor(path) }))
    .filter((row) => row.reason !== null);
  return { allowed: refused.length === 0, refused };
}
