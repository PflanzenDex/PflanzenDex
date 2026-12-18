// US-BES-12, round 6 (#2968): builds the rows of V002 from the normalized catalog: the species of the pool, then the cultivars
// that link to a species of the seeds or of the start list. Pure: no network and no file (the CLI reads and writes them).
import { normalize } from "@pflanzendex/core";
import { countBy } from "../output/report-counts.ts";
import type { CultivarLink } from "../resolve/cultivars.ts";
import type { CultivarOut, SpeciesRow } from "../rows/row-types.ts";
import { FEED_WIKIPEDIA, citedSource, sourced } from "./seed-sources.ts";
import type { SeedSource } from "./seed-sources.ts";
import { screenSpecies, speciesRowOf, withSources } from "./seed-species.ts";
import type {
  Dropped,
  DropReason,
  SeedBuild,
  SeedBuildReport,
  SeedRow,
  StartRow,
  SynonymDrop,
} from "./seed-model.ts";

export interface SeedBuildInput {
  readonly species: readonly SpeciesRow[];
  readonly cultivars: readonly CultivarOut[];
  /** The rows of the start list (V001): their names are never repeated. */
  readonly start: readonly StartRow[];
  /** The synonym records that GBIF confirms: `synonymKey(gbifKey, synonym)` to the time the record was read. */
  readonly verified: ReadonlyMap<string, string>;
}

/** A cultivar name as the generator writes it: `Genus epithet 'Cultivar'`. */
const CULTIVAR_NAME = /^(.+) '([^']+)'$/;
const MAX_CULTIVAR_LENGTH = 60;
/** The link of a weak cultivar: only a quoted line of its species' article names it (owner decision, 2026-12-18). */
const WEAK_LINK: CultivarLink = "species-article";

interface StartIndex {
  readonly latin: Set<string>;
  readonly gbif: Set<number>;
  readonly latinByGbif: Map<number, string>;
}

function startIndex(rows: readonly StartRow[]): StartIndex {
  const latin = new Set<string>();
  const gbif = new Set<number>();
  const latinByGbif = new Map<number, string>();
  for (const row of rows) {
    latin.add(normalize(row.latin));
    for (const syn of row.synonyms) latin.add(normalize(syn));
    if (row.gbifAcceptedKey !== null) {
      gbif.add(row.gbifAcceptedKey);
      latinByGbif.set(row.gbifAcceptedKey, row.latin);
    }
  }
  return { latin, gbif, latinByGbif };
}

/** The seed rows of the pool. Every name the seed writes is unique across the start list and the pool. */
export function buildSeedRows(input: SeedBuildInput): SeedBuild {
  const start = startIndex(input.start);
  const screened = screenSpecies(input.species, start);
  const taken = new Set<string>([
    ...start.latin,
    ...screened.candidates.map((c) => normalize(c.latin)),
  ]);
  const latinByGbif = new Map<number, string>(start.latinByGbif);
  for (const c of screened.candidates) {
    if (c.gbif) latinByGbif.set(c.gbif.key, c.latin);
  }
  const rows: SeedRow[] = [];
  const synonymsDropped: SynonymDrop[] = [];
  for (const c of screened.candidates) {
    const built = speciesRowOf(c, input.verified, taken);
    rows.push(built.row);
    synonymsDropped.push(...built.synonymDrops);
  }
  const dropped: Dropped[] = [...screened.dropped];
  for (const cv of input.cultivars) {
    const out = cultivarOf(cv, latinByGbif, taken);
    if (isRow(out)) rows.push(out);
    else dropped.push(out);
  }
  const sorted = sortByNameKey(rows);
  return {
    rows: sorted,
    report: reportOf(sorted, screened.startDuplicates, dropped, synonymsDropped),
  };
}

function isRow(out: SeedRow | Dropped): out is SeedRow {
  return "kind" in out;
}

/** The species and the cultivar of a cultivar name, or the reason it cannot be written. */
interface CultivarName {
  readonly species: string;
  readonly cultivar: string;
}

function cultivarName(
  cv: CultivarOut,
  latinByGbif: ReadonlyMap<number, string>,
): CultivarName | DropReason {
  const species = latinByGbif.get(cv.speciesKey);
  if (species === undefined) return "species-not-in-seeds";
  const parts = CULTIVAR_NAME.exec(cv.name);
  if (!parts || parts[1] !== species) return "name-mismatch";
  const cultivar = parts[2] ?? "";
  if (cultivar.length > MAX_CULTIVAR_LENGTH || cultivar.includes('"')) return "cultivar-name";
  return { species, cultivar };
}

/**
 * A cultivar is written only when its species is a row of the seeds or of the start list, its name is well formed and it is
 * not a weak link. A weak link is checked last, so its reason says that it is the only thing wrong with it; it does not
 * take its name, so a later cultivar of the same name is still written.
 */
function cultivarOf(
  cv: CultivarOut,
  latinByGbif: ReadonlyMap<number, string>,
  taken: Set<string>,
): SeedRow | Dropped {
  const name = cultivarName(cv, latinByGbif);
  if (typeof name === "string") return { name: cv.name, reason: name };
  const latin = `${name.species} '${name.cultivar}'`;
  const key = normalize(latin);
  if (taken.has(key)) return { name: cv.name, reason: "duplicate" };
  const latinSource = citedSource(
    cv.sources.find((c) => c.feed === FEED_WIKIPEDIA && c.value === cv.name) ?? null,
  );
  if (!latinSource) return { name: cv.name, reason: "no-source" };
  if (cv.link === WEAK_LINK) return { name: cv.name, reason: "weak-link" };
  taken.add(key);
  return cultivarRow(cv, name, latin, latinSource);
}

function cultivarRow(
  cv: CultivarOut,
  name: CultivarName,
  latin: string,
  latinSource: SeedSource,
): SeedRow {
  const { species, cultivar } = name;
  const de = sourced(cv.de);
  const en = sourced(cv.en);
  return {
    kind: "cultivar",
    latin,
    species,
    cultivar,
    tradeNames: [],
    german: de?.value ?? null,
    english: en?.value ?? null,
    familyLatin: null,
    familyGerman: null,
    synonyms: [],
    gbifAcceptedKey: null,
    sources: withSources({
      latin: latinSource,
      german: de?.source ?? null,
      english: en?.source ?? null,
    }),
  };
}

function sortByNameKey(rows: readonly SeedRow[]): SeedRow[] {
  return rows
    .map((row) => ({ row, key: normalize(row.latin) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map((entry) => entry.row);
}

function compareKeys(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function reportOf(
  rows: readonly SeedRow[],
  startDuplicates: readonly Dropped[],
  dropped: readonly Dropped[],
  synonymsDropped: readonly SynonymDrop[],
): SeedBuildReport {
  return {
    species: rows.filter((r) => r.kind === "species").length,
    cultivars: rows.filter((r) => r.kind === "cultivar").length,
    synonyms: rows.reduce((total, r) => total + r.synonyms.length, 0),
    startDuplicates,
    dropped,
    droppedByReason: countBy(dropped, (d) => d.reason),
    synonymsDropped,
  };
}
