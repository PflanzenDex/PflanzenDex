// US-QG-02, issue 3313: what `make test-changed` runs. Pure decisions: the CLI reads git and starts the runs, this file says which
// packages run, each in full or only the tests that the changes affect (Vitest --changed), and why. The packages are the
// workspaces of app/packages; a package imports the ones in UPSTREAM (its package.json), so a change in one reaches the others.
export const PACKAGES = ["core", "api", "db", "web"];
export const BASE = "origin/dev";

const UPSTREAM = { core: [], db: ["core"], api: ["core", "db"], web: ["core"] };

// The packages that a package imports, directly or through another one.
function reach(pkg) {
  const found = new Set();
  const walk = (name) => {
    for (const upstream of UPSTREAM[name]) {
      if (found.has(upstream)) continue;
      found.add(upstream);
      walk(upstream);
    }
  };
  walk(pkg);
  return found;
}

const NONE = { kind: "none" };
const MODULE = /\.(?:ts|tsx|js|mjs)$/;
const CONFIG = /^(?:vitest|vite)\.config\.[cm]?[jt]s$/;
const TSCONFIG = /^tsconfig[\w.-]*\.json$/;
const SETUP = /(?:^|\/)test-(?:global-)?setup\.[cm]?[jt]sx?$/;
const TOOL = /^(?:app\/tools\/|tools\/|\.claude\/hooks\/)/;

// Files outside the packages that every package's tests or config depend on: all four packages run in full.
const SHARED_FILES = new Set([
  "app/pnpm-lock.yaml",
  "app/pnpm-workspace.yaml",
  "app/package.json",
  "app/config/project/tsconfig.base.json",
  "app/tools/check/quality/coverage/coverage-config.mjs",
]);
const SHARED_PREFIXES = ["app/config/deploy/", "app/config/dev/"];

// Files outside the packages that the tests of one package read by path or import (a grep of the test files, issue 3313). A
// partial run cannot see a test that reads a file as text, so these runs are full.
const READ_BY = new Map([
  ["app/packages/e2e/support/display/screens.json", ["web"]],
  [".github/workflows/ci.yml", ["web"]],
  [".github/workflows/nightly.yml", ["web"]],
  [".github/workflows/deploy.yml", ["web"]],
  ["docs/specs/product/08-pokedex.md", ["web"]],
  ["docs/guides/operations/staging-deploy-and-backup.md", ["web"]],
  ["docs/guides/reference/design-system.md", ["web"]],
  ["app/tools/check/quality/console-guard/console-guard.mjs", ["web"]],
  ["app/config/lint/modules.config.mjs", ["db"]],
  ["app/config/gates/quality-limits.json", ["api"]],
]);

function ignored(pkg, rel) {
  if (/(?:^|\/)\.gitkeep$/.test(rel)) return true;
  return pkg === "web" && /^\.storybook\/.*\.(?:md|png)$/.test(rel);
}

function wide(pkg, reason) {
  return { kind: "wide", pkg, reason };
}

/** What one changed file of a package does: a module (partial run), a wide change (full run of the package) or nothing. */
function packageEffect(pkg, rel, status) {
  if (ignored(pkg, rel)) return NONE;
  if (status === "D")
    return wide(pkg, "a deleted or renamed module (no import shows what used it)");
  if (CONFIG.test(rel) || rel === "package.json" || TSCONFIG.test(rel))
    return wide(
      pkg,
      "a Vitest, Vite, package.json or tsconfig file (no import shows what it sets)",
    );
  if (SETUP.test(rel)) return wide(pkg, "a test setup file (it runs before every test file)");
  if (pkg === "db" && rel.startsWith("seeds/"))
    return wide(pkg, "database seed data, whatever its extension");
  if (MODULE.test(rel)) return { kind: "module", pkg };
  // The web messages and news entries are JSON modules that the code imports (or reads with import.meta.glob): the import graph
  // reaches them, so they are not a wide change.
  if (pkg === "web" && rel.startsWith("src/") && rel.endsWith(".json"))
    return { kind: "module", pkg };
  return wide(
    pkg,
    "a file that is no module (css, sql, html, json, image …): no import shows what reads it",
  );
}

function outsideEffect(path) {
  if (SHARED_FILES.has(path) || SHARED_PREFIXES.some((prefix) => path.startsWith(prefix)))
    return {
      kind: "outside",
      full: PACKAGES,
      reason: `${path} is shared by the tests or the config of every package`,
    };
  const readers = READ_BY.get(path);
  if (readers)
    return {
      kind: "outside",
      full: readers,
      reason: `${path} is read or imported by the tests of ${readers.join(", ")}`,
    };
  return NONE;
}

/** The effect of one change: `{ status, path }` from git (`D` for a deleted or renamed file, `--no-renames`). */
function effectOf({ status, path }) {
  const own = /^app\/packages\/(core|api|db|web)\/(.+)$/.exec(path);
  return own ? packageEffect(own[1], own[2], status) : outsideEffect(path);
}

function addTo(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

/**
 * The plan for the changes of a branch: `packages` in PACKAGES order, each `{ name, mode, reasons, files, upstream }` where mode is
 * "full" (vitest run), "partial" (vitest --changed) or "skip" (not launched). `dbNeeded`: api or db runs, so the test database
 * is needed. `toolNote`: a tool file changed (its tests are not part of this run). `nothingToRun`: no package launched.
 */
export function plan(changes) {
  const full = new Map(); // package -> reasons of its full run
  const files = new Map(); // package -> changed files of its own
  let toolNote = false;
  for (const entry of changes) {
    if (TOOL.test(entry.path)) toolNote = true;
    const effect = effectOf(entry);
    if (effect.kind === "module") addTo(files, effect.pkg, entry.path);
    else if (effect.kind === "wide") {
      addTo(files, effect.pkg, entry.path);
      addTo(full, effect.pkg, `${entry.path}: ${effect.reason}`);
    } else if (effect.kind === "outside") {
      for (const pkg of effect.full) {
        addTo(files, pkg, entry.path);
        addTo(full, pkg, effect.reason);
      }
    }
  }
  // A full run of a package runs its dependents in full too: their tests import it, and a change no import shows reaches them.
  for (const pkg of [...full.keys()]) {
    for (const dependent of PACKAGES.filter((name) => reach(name).has(pkg))) {
      addTo(full, dependent, `${pkg} runs in full: ${full.get(pkg)[0]}`);
    }
  }
  const packages = PACKAGES.map((name) => {
    const upstream = [...reach(name)].filter((pkg) => files.has(pkg));
    const own = files.get(name) ?? [];
    if (full.has(name))
      return { name, mode: "full", reasons: full.get(name), files: own, upstream };
    if (own.length === 0 && upstream.length === 0)
      return { name, mode: "skip", reasons: [], files: [], upstream: [] };
    return { name, mode: "partial", reasons: [], files: own, upstream };
  });
  const launched = packages.filter((p) => p.mode !== "skip");
  return {
    packages,
    dbNeeded: launched.some((p) => p.name === "api" || p.name === "db"),
    toolNote,
    nothingToRun: launched.length === 0,
  };
}

/** The Vitest arguments of one package: the partial run lists the affected tests against BASE, the full run is a plain run. */
export function vitestArgs(mode) {
  return mode === "partial"
    ? ["exec", "vitest", "run", `--changed=${BASE}`, "--passWithNoTests"]
    : ["exec", "vitest", "run"];
}

/**
 * The changes of a branch from two git outputs: `git diff --no-renames --name-status -z <merge base>` (status and path, NUL
 * separated) and `git ls-files --others --exclude-standard -z` (the untracked files, which count as added).
 */
export function parseChanges(diff, untracked) {
  const tokens = diff.split("\0");
  const changes = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const status = tokens[i];
    const path = tokens[i + 1];
    if (status && path) changes.push({ status, path });
  }
  for (const path of untracked.split("\0")) {
    if (path) changes.push({ status: "A", path });
  }
  return changes;
}
