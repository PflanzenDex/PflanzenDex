/* eslint-disable security/detect-non-literal-fs-filename -- the e2e tree and the web sources are fixed folders of this repository */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import type * as Screens from "./touched-screens";

// The import graph of the e2e tree (US-QG-02, issue 2289): the e2e files that import each file, and the files that the Playwright
// config loads. select-specs.ts reads it. Plain Node runs this file (the CI changes job installs nothing): the sibling module is
// loaded by its file name, and only types are imported statically (`import type` is stripped before any resolution).

const { specifiersOf }: typeof Screens = await import(
  new URL("./touched-screens.ts", import.meta.url).href
);

/** The e2e package folder in the repository, with a trailing slash. */
export const E2E = "app/packages/e2e/";
/** The repository root: this file's folder is six levels below it. */
export const REPO = fileURLToPath(new URL("../../../../../../", import.meta.url));
const CONFIG = `${E2E}playwright.config.ts`;
const SOURCE = /\.(ts|tsx|mjs)$/;
/** A quoted relative path (the reporters of the config are named so, not imported). */
const PATH_STRING = /"(\.\.?\/[^"]+)"/g;

/** The import graph of the e2e tree (repository paths): the importers of each file, the files that the config loads, and the sources. */
export type Graph = {
  reverse: ReadonlyMap<string, readonly string[]>;
  config: ReadonlySet<string>;
  present: ReadonlySet<string>;
};

function isFile(path: string): boolean {
  return (
    !path.startsWith("..") && existsSync(join(REPO, path)) && statSync(join(REPO, path)).isFile()
  );
}

/** The repository file that a relative path names (the extension and index are tried as the bundler does). */
function resolveFile(from: string, spec: string): string | null {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  return (
    [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}/index.ts`].find(isFile) ?? null
  );
}

function resolveAll(from: string, specs: readonly string[]): string[] {
  return specs
    .map((spec) => resolveFile(from, spec))
    .filter((found): found is string => found !== null);
}

/** The repository files that the relative imports of one source name. */
function importsOf(file: string): string[] {
  const text = readFileSync(join(REPO, file), "utf8");
  return resolveAll(
    file,
    specifiersOf(text).filter((spec) => spec.startsWith(".")),
  );
}

/** The repository files that the quoted paths of the config name (its reporters). */
function pathsOf(file: string): string[] {
  const text = readFileSync(join(REPO, file), "utf8");
  return resolveAll(
    file,
    [...text.matchAll(PATH_STRING)].map((match) => match[1] ?? ""),
  );
}

/** What the config loads from one file: its imports and, for the config itself, the reporters it names. */
function loadedBy(file: string): string[] {
  return file === CONFIG ? [...importsOf(file), ...pathsOf(file)] : importsOf(file);
}

/** The import graph of the e2e tree and the files the Playwright config loads (its imports and reporters, transitively, and the package files). */
export function readGraph(): Graph {
  const folders = ["tests", "support"].map((folder) => `${E2E}${folder}/`);
  const sources = folders.flatMap((folder) =>
    readdirSync(join(REPO, folder), { recursive: true })
      .map(String)
      .filter((file) => SOURCE.test(file) && !file.endsWith(".d.ts"))
      .map((file) => folder + file),
  );
  sources.push(CONFIG);
  const reverse = new Map<string, string[]>();
  for (const from of sources)
    for (const to of importsOf(from)) reverse.set(to, [...(reverse.get(to) ?? []), from]);
  const config = new Set<string>([CONFIG, `${E2E}package.json`, `${E2E}tsconfig.json`]);
  for (const file of config) if (SOURCE.test(file)) for (const to of loadedBy(file)) config.add(to);
  return { reverse, config, present: new Set(sources) };
}
