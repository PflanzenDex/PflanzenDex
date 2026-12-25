/* eslint-disable security/detect-non-literal-fs-filename -- the e2e tree, the register and the web sources are fixed folders of this repository */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isRunSpec } from "./run-specs";
import { E2E, REPO, readGraph, type Graph } from "./select-graph";
import { HUBS, classify, readImporters, type Importers } from "./touched-screens";

// The spec selection of the browser tests (US-QG-02, issue 2289): the specs of `make e2e` that a diff touches, from the register
// spec-units.json (beside this file: the web units each spec opens), the import graph of the web sources and the import graph
// of the e2e tree (select-graph.ts). `make touched-specs` runs it through tsx (`node --import tsx`), like the other e2e command lines.

/** Test declarations per shard: the full set has 100 (the nightly ran 42 minutes for it), so it takes three shards of about 14 minutes. */
export const TESTS_PER_SHARD = 34;
/** The most shards one run takes (the Free plan runs 20 jobs at once, see ci.yml). */
export const MAX_SPEC_SHARDS = 3;

/** One register entry: the web units a spec opens; a spec with no unit says why (support only, or the core set). */
export type SpecEntry = { units: string[]; core?: boolean; support?: string };
/** The register, keyed by the spec path relative to the e2e package. */
export type Register = Record<string, SpecEntry>;
/** The specs of a run: `all` is the full set (the outputs carry no list); else the chosen specs. */
export type Selection = { all: boolean; specs: string[] };

const SELECTION = `${E2E}support/display/selection/`;
const SAFE = /^[A-Za-z0-9._/-]+$/;

/** The unit a changed file of the web app stands for, or "all" (shared code, styles, the frame, the web config and public files). */
function verdictOf(
  file: string,
): { kind: "ignored" } | { kind: "all" } | { kind: "unit"; unit: string } {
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

/** What a run has found so far: the chosen specs, whether the full set runs, and the changed helpers that wait for their importers. */
type Scan = {
  all: boolean;
  core: boolean;
  units: Set<string>;
  helpers: string[];
  chosen: Set<string>;
};

/** A run spec the register lists is chosen; one it does not list makes the run the whole set. */
function takeSpec(rel: string, register: Register, scan: Scan): void {
  if (Object.hasOwn(register, rel)) scan.chosen.add(rel);
  else scan.all = true;
}

/** Sorts one changed file: the core set, a run spec, a helper of the e2e tree, or a web unit (or none). */
function scanFile(file: string, register: Register, graph: Graph, scan: Scan): void {
  if (graph.config.has(file) || file.startsWith(SELECTION)) {
    scan.core = true;
  } else if (file.startsWith(E2E)) {
    const rel = file.slice(E2E.length);
    if (isRunSpec(rel)) takeSpec(rel, register, scan);
    else scan.helpers.push(file);
  } else {
    const verdict = verdictOf(file);
    if (verdict.kind === "all") scan.core = true;
    if (verdict.kind === "unit") scan.units.add(verdict.unit);
  }
}

/** The register's specs that open a changed web unit, or a unit that imports it directly. A hub (the shell, the area parts) never picks a spec: most specs open it. */
function addUnitSpecs(scan: Scan, register: Register, importers: Importers): void {
  const touched = new Set(scan.units);
  for (const unit of scan.units) for (const up of importers.get(unit) ?? []) touched.add(up);
  for (const [rel, entry] of Object.entries(register))
    if (entry.units.some((unit) => touched.has(unit) && !HUBS.has(unit))) scan.chosen.add(rel);
}

/** The specs that import a changed helper, directly or through other helpers. */
function addHelperSpecs(
  scan: Scan,
  register: Register,
  reverse: ReadonlyMap<string, readonly string[]>,
): void {
  for (const file of filesReaching(scan.helpers, reverse))
    if (file.startsWith(E2E) && isRunSpec(file.slice(E2E.length)))
      takeSpec(file.slice(E2E.length), register, scan);
}

/** The register's specs that a diff of this selection touches. A spec the register does not name runs the whole set. */
export function selectSpecs(
  files: readonly string[],
  register: Register,
  graph: Graph,
  importers: Importers,
): Selection {
  const scan: Scan = { all: false, core: false, units: new Set(), helpers: [], chosen: new Set() };
  for (const file of files) scanFile(file, register, graph, scan);
  addUnitSpecs(scan, register, importers);
  addHelperSpecs(scan, register, graph.reverse);
  if (scan.all) return { all: true, specs: [] };
  if (scan.core)
    for (const [rel, entry] of Object.entries(register)) if (entry.core) scan.chosen.add(rel);
  return { all: false, specs: [...scan.chosen].sort() };
}

/** The static count of test declarations of one spec: the tests of a spec that loops over views count once (a known undercount). */
export function testCount(rel: string): number {
  return (readFileSync(join(REPO, E2E, rel), "utf8").match(/^\s*test\(/gm) ?? []).length;
}

/** The shards of a run with this many test declarations: one per 34, at most three, none for no test. */
export function shardsOf(tests: number): number[] {
  const count = tests === 0 ? 0 : Math.min(MAX_SPEC_SHARDS, Math.ceil(tests / TESTS_PER_SHARD));
  return Array.from({ length: count }, (_, index) => index + 1);
}

/** The output lines of the CI step (the GitHub output format): the specs, the shards and the test count of the run. */
export function outputLines(selection: Selection, register: Register): string[] {
  const specs = selection.all ? Object.keys(register).sort() : selection.specs;
  for (const spec of specs) if (!SAFE.test(spec)) throw new Error(`unsafe spec path: ${spec}`);
  const tests = specs.reduce((sum, rel) => sum + testCount(rel), 0);
  return [
    `e2e-specs=${selection.all ? "" : selection.specs.join(" ")}`,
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
    process.stdout.write(outputLines({ all: true, specs: [] }, register).join("\n") + "\n");
    return 0;
  }
  const range = base.includes("..") ? base : `${base}..HEAD`;
  const diff = execFileSync("git", ["diff", "--name-only", range], { encoding: "utf8" });
  const selection = selectSpecs(
    diff.split("\n").filter(Boolean),
    register,
    readGraph(),
    readImporters(),
  );
  process.stdout.write(outputLines(selection, register).join("\n") + "\n");
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
