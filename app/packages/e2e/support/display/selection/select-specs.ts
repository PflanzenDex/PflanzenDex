/* eslint-disable security/detect-non-literal-fs-filename -- the e2e tree, the register and the web sources are fixed folders of this repository */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type * as Runs from "./run-specs";
import type * as Graphs from "./select-graph";
import type * as Screens from "./touched-screens";
import type * as Scope from "./ui-scope";

// The spec selection of the browser tests (US-QG-02, issue 2289): the specs of `make e2e` that a diff touches, from the register
// spec-units.json (beside this file: the web units each spec opens), the import graph of the web sources and the import graph of
// the e2e tree (select-graph.ts). `make touched-specs` runs it with plain Node (the CI changes job installs nothing); the siblings
// are loaded by their file names, so no loader is needed.

const { isUnread }: typeof Scope = await import(new URL("./ui-scope.ts", import.meta.url).href);
const { isRunSpec }: typeof Runs = await import(new URL("./run-specs.ts", import.meta.url).href);
const { E2E, REPO, readGraph }: typeof Graphs = await import(
  new URL("./select-graph.ts", import.meta.url).href
);
const { HUBS, classify, readImporters }: typeof Screens = await import(
  new URL("./touched-screens.ts", import.meta.url).href
);

/** Test declarations per shard: the full set has 100 (the nightly ran 42 minutes for it), so it takes three shards of about 14 minutes. */
export const TESTS_PER_SHARD = 34;
/** The most shards one run takes (the Free plan runs 20 jobs at once, see ci.yml). */
export const MAX_SPEC_SHARDS = 3;

/** One register entry: the web units a spec opens; a spec with no unit says why (support only, or the core set). */
export type SpecEntry = { units: string[]; core?: boolean; support?: string };
/** The register, keyed by the spec path relative to the e2e package. */
export type Register = Record<string, SpecEntry>;

const SELECTION = `${E2E}support/display/selection/`;
const SAFE = /^[A-Za-z0-9._/-]+$/;

/** The unit a changed file of the web app stands for, or "all" (shared code, styles, the frame, the web config and public files). */
function verdictOf(
  file: string,
): { kind: "ignored" } | { kind: "all" } | { kind: "unit"; unit: string } {
  if (isUnread(file)) return { kind: "ignored" };
  if (file === "Makefile" || file.startsWith(".github/")) return { kind: "all" };
  if (!file.startsWith("app/packages/web/") || file.startsWith("app/packages/web/.storybook/"))
    return { kind: "ignored" };
  if (file.startsWith("app/packages/web/src/app/frame/")) return { kind: "all" };
  return classify(file);
}

/** The e2e files that reach a changed file through imports (the changed files included). */
function filesReaching(
  changed: readonly string[],
  reverse: ReadonlyMap<string, readonly string[]>,
): Set<string> {
  const reached = new Set(changed);
  for (const file of reached) for (const up of reverse.get(file) ?? []) reached.add(up);
  return reached;
}

/** What a run has found so far: whether the core set runs, the changed web units, the changed helpers that wait for their importers, and the chosen specs. */
type Scan = {
  core: boolean;
  units: Set<string>;
  helpers: string[];
  chosen: Set<string>;
};

/** Sorts one changed file: the core set, a run spec, a helper of the e2e tree, or a web unit (or none). */
function scanFile(file: string, graph: Graphs.Graph, scan: Scan): void {
  if (graph.config.has(file) || file.startsWith(SELECTION)) {
    scan.core = true;
  } else if (file.startsWith(E2E)) {
    const rel = file.slice(E2E.length);
    if (isRunSpec(rel)) scan.chosen.add(rel);
    else scan.helpers.push(file);
  } else {
    const verdict = verdictOf(file);
    if (verdict.kind === "all") scan.core = true;
    if (verdict.kind === "unit") scan.units.add(verdict.unit);
  }
}

/** The register's specs that open a changed web unit, or a unit that imports it directly. A hub (the shell, the area parts) that imports a changed unit picks no spec: most specs open it. */
function addUnitSpecs(scan: Scan, register: Register, importers: Screens.Importers): void {
  const touched = new Set(scan.units);
  for (const unit of scan.units)
    for (const up of importers.get(unit) ?? []) if (!HUBS.has(up)) touched.add(up);
  for (const [rel, entry] of Object.entries(register))
    if (entry.units.some((unit) => touched.has(unit))) scan.chosen.add(rel);
}

/** The specs that import a changed helper, directly or through other helpers. */
function addHelperSpecs(scan: Scan, reverse: ReadonlyMap<string, readonly string[]>): void {
  for (const file of filesReaching(scan.helpers, reverse))
    if (file.startsWith(E2E) && isRunSpec(file.slice(E2E.length)))
      scan.chosen.add(file.slice(E2E.length));
}

/** The specs that a diff of this selection touches: the register's specs of a changed unit, the specs that import a changed helper, a changed spec itself, the core set; a deleted spec selects nothing. */
export function selectSpecs(
  files: readonly string[],
  register: Register,
  graph: Graphs.Graph,
  importers: Screens.Importers,
): string[] {
  const scan: Scan = { core: false, units: new Set(), helpers: [], chosen: new Set() };
  for (const file of files) scanFile(file, graph, scan);
  addUnitSpecs(scan, register, importers);
  addHelperSpecs(scan, graph.reverse);
  if (scan.core)
    for (const [rel, entry] of Object.entries(register)) if (entry.core) scan.chosen.add(rel);
  return [...scan.chosen].filter((rel) => graph.present.has(`${E2E}${rel}`)).sort();
}

/** The static count of test declarations in the text of a spec: a spec that loops over views counts once (a known undercount); at least one, so a chosen spec always gets a shard. */
export function countTests(text: string): number {
  return Math.max(1, (text.match(/^\s*test\(/gm) ?? []).length);
}

/** The static count of test declarations of one spec of the e2e package (see countTests). */
export function testCount(rel: string): number {
  return countTests(readFileSync(join(REPO, E2E, rel), "utf8"));
}

/** The shards of a run with this many test declarations: one per 34, at most three, none for no test. */
export function shardsOf(tests: number): number[] {
  const count = tests === 0 ? 0 : Math.min(MAX_SPEC_SHARDS, Math.ceil(tests / TESTS_PER_SHARD));
  return Array.from({ length: count }, (_, index) => index + 1);
}

/** The output lines of the CI step (the GitHub output format): the specs (none for the full set, which `make e2e` runs without a list), the shards and the test count. */
export function outputLines(specs: readonly string[], full: boolean): string[] {
  for (const spec of specs) if (!SAFE.test(spec)) throw new Error(`unsafe spec path: ${spec}`);
  const tests = specs.reduce((sum, rel) => sum + testCount(rel), 0);
  return [
    `e2e-specs=${full ? "" : specs.join(" ")}`,
    `e2e-shards=${JSON.stringify(tests === 0 ? [] : shardsOf(tests))}`,
    `e2e-count=${tests}`,
  ];
}

function readRegister(): Register {
  return JSON.parse(
    readFileSync(new URL("./spec-units.json", import.meta.url), "utf8"),
  ) as Register;
}

/** `[base-sha | range]`: none or all zeros means the full set; else the diff base..HEAD or the range (`HEAD^1...HEAD^2`). */
function main(argv: readonly string[]): number {
  const base = argv[0] ?? "";
  const register = readRegister();
  if (base === "" || /^0+$/.test(base)) {
    process.stdout.write(outputLines(Object.keys(register).sort(), true).join("\n") + "\n");
    return 0;
  }
  const range = base.includes("..") ? base : `${base}..HEAD`;
  const diff = execFileSync("git", ["diff", "--name-only", range], { encoding: "utf8" });
  const specs = selectSpecs(
    diff.split("\n").filter(Boolean),
    register,
    readGraph(),
    readImporters(),
  );
  process.stdout.write(outputLines(specs, false).join("\n") + "\n");
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
