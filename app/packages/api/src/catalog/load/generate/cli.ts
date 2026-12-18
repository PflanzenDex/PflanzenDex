// The catalog generator (TE-12, #2967): collect, match, names, cultivars, dedupe, output. It takes its network, disk and clock
// from the caller (tests pass fixtures; the real ones are at the end of this file), so a test never touches the network.
// Options: --out <dir> (or CATALOG_GENERATE_OUT), --cache <dir> (or CATALOG_GENERATE_CACHE), --limit <n> (smoke run).
// Started directly (`tsx cli.ts --out <dir> --cache <dir>`) it runs; imported by a test it only exports.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { START_SPECIES } from "../start-species.ts";
import { collect } from "./collect/collect.ts";
import type { Candidate, Collected } from "./collect/collect.ts";
import { readName } from "./identity.ts";
import type { NameParts } from "./identity.ts";
import { buildReport, normalizedCatalog } from "./output/render.ts";
import { renderMarkdown } from "./output/render-markdown.ts";
import { realDeps } from "./real-deps.ts";
import { FeedError } from "./source/client.ts";
import type { FeedClient } from "./source/client.ts";
import { resolveArticleCultivars } from "./resolve/article-cultivars.ts";
import { resolveCultivars } from "./resolve/cultivars.ts";
import type { CultivarRun } from "./resolve/cultivars.ts";
import { resolveAll } from "./resolve/match.ts";
import type { Matched } from "./resolve/match.ts";
import { createFamilyNames, namesFor } from "./resolve/names.ts";
import { dedupe, startKeys } from "./rows/dedupe.ts";
import type { Enriched } from "./rows/row-types.ts";

export interface GenerateDeps {
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly client: (cacheDir: string) => FeedClient;
  /** Writes one text file; the caller creates the folder. */
  readonly write: (file: string, text: string) => Promise<void>;
  readonly out: (line: string) => void;
  readonly now: () => Date;
}

export interface GenerateOptions {
  readonly outDir: string;
  readonly cacheDir: string;
  readonly limit: number | undefined;
}

const KNOWN_FLAGS = new Set(["out", "cache", "limit"]);
const FLAG_PREFIX = "--";
const FLAG_AND_VALUE = 2;
const EXIT_OK = 0;
const EXIT_SOURCE_FAILURE = 1;
const EXIT_BAD_CALL = 2;
const JSON_INDENT = 2;
/** The first two entries of process.argv are the runtime and the script. */
const ARGV_AFTER_RUNTIME_AND_FILE = 2;

/** Reads the options; a missing folder or a bad number is an error text, never a default that hides it. */
export function parseOptions(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): GenerateOptions | { readonly error: string } {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += FLAG_AND_VALUE) {
    const flag = argv[i] ?? "";
    const value = argv[i + 1];
    if (!flag.startsWith(FLAG_PREFIX) || value === undefined || value.startsWith(FLAG_PREFIX)) {
      return { error: `expected a --flag and its value, got "${flag}"` };
    }
    const name = flag.slice(FLAG_PREFIX.length);
    if (!KNOWN_FLAGS.has(name)) return { error: `unknown option ${flag}` };
    flags.set(name, value);
  }
  const outDir = flags.get("out") ?? env.CATALOG_GENERATE_OUT;
  const cacheDir = flags.get("cache") ?? env.CATALOG_GENERATE_CACHE;
  if (!outDir) return { error: "missing --out (or CATALOG_GENERATE_OUT)" };
  if (!cacheDir)
    return {
      error: "missing --cache (or CATALOG_GENERATE_CACHE): raw answers are kept outside the repo",
    };
  const limitText = flags.get("limit");
  const limit = limitText === undefined ? undefined : Number(limitText);
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    return { error: "--limit must be a whole number above 0" };
  }
  return { outDir, cacheDir, limit };
}

/** The Latin names the start list holds (rows and synonyms), read by the name rule. */
function startListParts(): NameParts[] {
  const parts: NameParts[] = [];
  for (const row of START_SPECIES) {
    for (const text of [row.latin, ...row.synonyms]) {
      const reading = readName(text);
      if (reading.kind === "name") parts.push(reading.parts);
    }
  }
  return parts;
}

/** Runs the generator; returns the exit code (0 on a written run, 2 on a bad call, 1 on a source failure). */
export async function runCatalogGenerate(deps: GenerateDeps): Promise<number> {
  const parsed = parseOptions(deps.argv, deps.env);
  if ("error" in parsed) {
    deps.out(`generate: ${parsed.error}`);
    return EXIT_BAD_CALL;
  }
  try {
    await generateInto(deps, parsed);
    return EXIT_OK;
  } catch (error) {
    if (!(error instanceof FeedError)) throw error;
    deps.out(`generate: stopped, nothing written: ${error.message} (${error.url})`);
    return EXIT_SOURCE_FAILURE;
  }
}

/** The cultivars of a run: the Wikidata items (by genus and by houseplant parent) and the Wikipedia articles, one report. */
async function cultivarsOf(
  client: FeedClient,
  collected: Collected,
  matched: readonly Matched[],
): Promise<CultivarRun> {
  const items = await resolveCultivars(client, matched);
  const articles = await resolveArticleCultivars(client, matched, collected.cultivarPages);
  return {
    cultivars: [...items.cultivars, ...articles.cultivars],
    skipped: [...items.skipped, ...articles.skipped],
    examined: items.examined + articles.examined,
  };
}

/** One run: collect, match, names, cultivars, dedupe, then the three files. A source failure throws before any file is written. */
async function generateInto(deps: GenerateDeps, parsed: GenerateOptions): Promise<void> {
  const client = deps.client(parsed.cacheDir);
  const generatedAt = deps.now().toISOString();

  const collected = await collect(client, { limit: parsed.limit });
  const ornamentalOnly = collected.skipped.filter((s) => s.reason === "ornamental-only").length;
  deps.out(
    `collect: ${collected.candidates.length} candidates, ${collected.skipped.length - ornamentalOnly} without a Latin name, ` +
      `${ornamentalOnly} listed only by an ornamental-plant source (not kept)`,
  );

  const startCandidates: Candidate[] = START_SPECIES.map((s) => ({
    name: s.latin,
    wikidataId: null,
    refs: [],
    listedBy: [],
  }));
  const startMatch = await resolveAll(client, startCandidates);
  const starts = startKeys(
    startListParts(),
    startMatch.matched.map((m) => m.gbif.key),
  );
  deps.out(
    `start list: ${startMatch.matched.length} of ${START_SPECIES.length} names accepted by GBIF`,
  );

  const match = await resolveAll(client, collected.candidates);
  deps.out(`match: ${match.matched.length} accepted, ${match.skipped.length} skipped`);

  const families = createFamilyNames(client);
  const enriched: Enriched[] = [];
  for (const m of match.matched) {
    enriched.push({ matched: m, names: await namesFor(m, collected.items, families) });
  }
  const cultivars = await cultivarsOf(client, collected, match.matched);
  deps.out(
    `cultivars: ${cultivars.cultivars.length} named, ${cultivars.skipped.length} not written`,
  );
  const deduped = dedupe({ species: enriched, cultivars: cultivars.cultivars, start: starts });
  deps.out(
    `dedupe: ${deduped.species.length} species rows, ${deduped.cultivars.length} cultivar rows, ` +
      `${deduped.folded.length} folded, ${deduped.duplicatesOfStart.length} duplicates of the start list`,
  );

  const input = {
    generatedAt,
    collected,
    match,
    startMatch,
    startListNames: START_SPECIES.length,
    cultivars,
    deduped,
  };
  const report = buildReport(input);
  await deps.write(
    `${parsed.outDir}/catalog-normalized.json`,
    `${JSON.stringify(normalizedCatalog(input), null, JSON_INDENT)}\n`,
  );
  await deps.write(
    `${parsed.outDir}/catalog-report.json`,
    `${JSON.stringify(report, null, JSON_INDENT)}\n`,
  );
  await deps.write(`${parsed.outDir}/catalog-report.md`, renderMarkdown(report));
  deps.out(`written: ${parsed.outDir}`);
}

// eslint-disable-next-line security/detect-non-literal-fs-filename -- argv[1] is the path this file was started with: compared, never read
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runCatalogGenerate(
    realDeps(process.argv.slice(ARGV_AFTER_RUNTIME_AND_FILE)),
  );
}
