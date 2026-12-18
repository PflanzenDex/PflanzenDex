// US-BES-12, round 6 (#2968): the seed writer. It reads the normalized catalog of the generator and the start list (V001), and
// writes the next seed file as a new file (an applied seed is never overwritten) and a report of what it left out (P-10).
// No network: the synonym records come from the generator cache. Run with tsx; the output is formatted by prettier afterwards.
import { realpathSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { NORMALIZED_SCHEMA } from "../output/render.ts";
import type { NormalizedCatalog } from "../output/render.ts";
import { diskCache } from "../source/cache.ts";
import { readSynonymRecords } from "./seed-cache.ts";
import { buildSeedRows } from "./seed-rows.ts";
import type { SeedBuildReport, StartRow } from "./seed-model.ts";

const SEED_FORMAT = 1;
const JSON_INDENT = 2;
const ARGV_AFTER_RUNTIME_AND_FILE = 2;
const FLAG_PAIR = 2;
const FLAGS: readonly string[] = ["--normalized", "--cache", "--start", "--out", "--report"];
const USAGE =
  "usage: seed/seed-cli.ts --normalized <catalog-normalized.json> --cache <dir> --start <V001.json> --out <new seed file> --report <report.json>";

export interface SeedArgs {
  readonly normalized: string;
  readonly cache: string;
  readonly start: string;
  readonly out: string;
  readonly report: string;
}

/** Reads the flags of this run in pairs; every flag takes one value and each of them is required. */
export function parseSeedArgs(argv: readonly string[]): SeedArgs {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += FLAG_PAIR) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === undefined || value === undefined || !FLAGS.includes(flag)) throw new Error(USAGE);
    values.set(flag, value);
  }
  const need = (flag: string): string => {
    const value = values.get(flag);
    if (value === undefined) throw new Error(USAGE);
    return value;
  };
  return {
    normalized: need("--normalized"),
    cache: need("--cache"),
    start: need("--start"),
    out: need("--out"),
    report: need("--report"),
  };
}

async function readText(path: string): Promise<string> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a path the operator names with a flag of this run
  return readFile(path, "utf8");
}

async function writeNew(path: string, text: string): Promise<void> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the seed file of this run; flag wx refuses an existing file
  await writeFile(path, text, { encoding: "utf8", flag: "wx" });
}

async function writeReport(path: string, text: string): Promise<void> {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the report of this run, named by --report
  await writeFile(path, text, "utf8");
}

function parseNormalized(text: string): NormalizedCatalog {
  const catalog = JSON.parse(text) as NormalizedCatalog;
  if (catalog.schema !== NORMALIZED_SCHEMA)
    throw new Error(`not a normalized catalog: ${String(catalog.schema)}`);
  return catalog;
}

function parseStart(text: string): readonly StartRow[] {
  const file = JSON.parse(text) as { readonly format: number; readonly rows: readonly StartRow[] };
  if (file.format !== SEED_FORMAT)
    throw new Error(`not a seed file of format ${SEED_FORMAT}: ${file.format}`);
  return file.rows;
}

/** The line the writer prints: the counts of the seed, and what it left out by reason (P-10, weak links included). */
export function seedSummary(report: SeedBuildReport): string {
  const { species, cultivars, synonyms, droppedByReason } = report;
  const leftOut = Object.entries(droppedByReason).map(([reason, count]) => `${reason} ${count}`);
  const left = leftOut.length > 0 ? leftOut.join(", ") : "none";
  return `seed: ${species} species, ${cultivars} cultivars, ${synonyms} synonyms; left out: ${left}`;
}

/** Writes the seed file and the report, and returns the line to print. */
export async function runSeedWrite(args: SeedArgs): Promise<string> {
  const catalog = parseNormalized(await readText(args.normalized));
  const start = parseStart(await readText(args.start));
  const verified = await readSynonymRecords(diskCache(args.cache), catalog.species);
  const build = buildSeedRows({
    species: catalog.species,
    cultivars: catalog.cultivars,
    start,
    verified,
  });
  await writeNew(
    args.out,
    `${JSON.stringify({ format: SEED_FORMAT, rows: build.rows }, null, JSON_INDENT)}\n`,
  );
  await writeReport(args.report, `${JSON.stringify(build.report, null, JSON_INDENT)}\n`);
  return seedSummary(build.report);
}

// eslint-disable-next-line security/detect-non-literal-fs-filename -- argv[1] is compared with this file, never read
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(await runSeedWrite(parseSeedArgs(process.argv.slice(ARGV_AFTER_RUNTIME_AND_FILE))));
}
