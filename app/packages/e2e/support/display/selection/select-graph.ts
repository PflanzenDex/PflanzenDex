/* eslint-disable security/detect-non-literal-fs-filename -- the e2e tree and the web sources are fixed folders of this repository */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { specifiersOf } from "./touched-screens";

// The import graph of the e2e tree (US-QG-02, issue 2289): the e2e files that import each file, and the files that the Playwright
// config loads. select-specs.ts reads it; it runs through tsx (`node --import tsx`), so its relative imports need no extension.

/** The e2e package folder in the repository, with a trailing slash. */
export const E2E = "app/packages/e2e/";
/** The repository root: this file's folder is six levels below it. */
export const REPO = fileURLToPath(new URL("../../../../../../", import.meta.url));
const SOURCE = /\.(ts|tsx|mjs)$/;

/** The import graph of the e2e tree (repository paths): the importers of each file, and the files that the config loads. */
export type Graph = {
  reverse: ReadonlyMap<string, readonly string[]>;
  config: ReadonlySet<string>;
};

function isFile(path: string): boolean {
  return (
    !path.startsWith("..") && existsSync(join(REPO, path)) && statSync(join(REPO, path)).isFile()
  );
}

/** The repository file that a relative import names (the extension and index are tried as the bundler does). */
function resolveFile(from: string, spec: string): string | null {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  return (
    [base, `${base}.ts`, `${base}.tsx`, `${base}.mjs`, `${base}/index.ts`].find(isFile) ?? null
  );
}

function importsOf(file: string): string[] {
  const text = readFileSync(join(REPO, file), "utf8");
  return specifiersOf(text)
    .filter((spec) => spec.startsWith("."))
    .map((spec) => resolveFile(file, spec))
    .filter((found): found is string => found !== null);
}

/** The import graph of the e2e tree and the files the Playwright config loads (its imports, transitively, and the package files). */
export function readGraph(): Graph {
  const folders = ["tests", "support"].map((folder) => `${E2E}${folder}/`);
  const sources = folders.flatMap((folder) =>
    readdirSync(join(REPO, folder), { recursive: true })
      .map(String)
      .filter((file) => SOURCE.test(file) && !file.endsWith(".d.ts"))
      .map((file) => folder + file),
  );
  sources.push(`${E2E}playwright.config.ts`);
  const reverse = new Map<string, string[]>();
  for (const from of sources)
    for (const to of importsOf(from)) reverse.set(to, [...(reverse.get(to) ?? []), from]);
  const config = new Set<string>([
    `${E2E}playwright.config.ts`,
    `${E2E}package.json`,
    `${E2E}tsconfig.json`,
  ]);
  for (const file of config)
    if (SOURCE.test(file)) for (const to of importsOf(file)) config.add(to);
  return { reverse, config };
}
