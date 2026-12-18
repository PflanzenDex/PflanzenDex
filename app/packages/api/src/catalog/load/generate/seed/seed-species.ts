// US-BES-12, round 6 (#2968): the species rows of the seed file. A species enters only with a name in normal form, a source
// for its Latin name and no start-list duplicate; a synonym enters only with a GBIF record that confirms it (never by name alone).
import { normalize } from "@pflanzendex/core";
import type { SpeciesRow } from "../rows/row-types.ts";
import type { Cited } from "../resolve/names.ts";
import type {
  Candidate,
  Dropped,
  DropReason,
  GbifRecord,
  SeedRow,
  SourceMap,
  SynonymDrop,
} from "./seed-model.ts";
import { isBinomial, synonymsOf } from "./seed-names.ts";
import {
  FEED_GBIF,
  FEED_WIKIPEDIA,
  citedSource,
  dayOf,
  gbifRecordSource,
  sourced,
} from "./seed-sources.ts";
import type { SeedSource, Sourced } from "./seed-sources.ts";

export interface ScreenInput {
  readonly latin: ReadonlySet<string>;
  readonly gbif: ReadonlySet<number>;
}

export interface Screened {
  readonly candidates: readonly Candidate[];
  readonly startDuplicates: readonly Dropped[];
  readonly dropped: readonly Dropped[];
}

const isKey = (key: number): boolean => Number.isInteger(key) && key > 0;

/** The GBIF record of a species: its accepted key with the day of the last GBIF entry, or null when either is missing. */
export function gbifRecordOf(sp: SpeciesRow): GbifRecord | null {
  const last = [...sp.sources].reverse().find((c) => c.feed === FEED_GBIF);
  if (!last?.retrievedAt || !isKey(sp.gbifKey)) return null;
  return { key: sp.gbifKey, day: dayOf(last.retrievedAt) };
}

/** The source of the Latin name: the GBIF record when there is one, else the Wikipedia article that names the species. */
export function latinSourceOf(sp: SpeciesRow, gbif: GbifRecord | null): SeedSource | null {
  if (gbif) return gbifRecordSource(gbif.key, gbif.day);
  const article: Cited | null =
    sp.sources.find((c) => c.feed === FEED_WIKIPEDIA && c.value === sp.name) ?? null;
  return citedSource(article);
}

/** Leaves out the species that are not binomials, have no source, or repeat the start list or the pool. */
export function screenSpecies(species: readonly SpeciesRow[], start: ScreenInput): Screened {
  const candidates: Candidate[] = [];
  const startDuplicates: Dropped[] = [];
  const dropped: Dropped[] = [];
  const seenLatin = new Set<string>();
  const seenGbif = new Set<number>();
  for (const sp of species) {
    const gbif = gbifRecordOf(sp);
    const latinSource = latinSourceOf(sp, gbif);
    const verdict = screenVerdict(sp, start, { latin: seenLatin, gbif: seenGbif }, latinSource);
    if (verdict === "start-list") startDuplicates.push({ name: sp.name, reason: verdict });
    else if (verdict !== null) dropped.push({ name: sp.name, reason: verdict });
    else if (latinSource) {
      seenLatin.add(normalize(sp.name));
      seenGbif.add(sp.gbifKey);
      candidates.push({ sp, latin: sp.name, gbif, latinSource });
    }
  }
  return { candidates, startDuplicates, dropped };
}

function screenVerdict(
  sp: SpeciesRow,
  start: ScreenInput,
  seen: { readonly latin: ReadonlySet<string>; readonly gbif: ReadonlySet<number> },
  latinSource: SeedSource | null,
): DropReason | null {
  if (!isBinomial(sp.name)) return "not-binomial";
  if (start.latin.has(normalize(sp.name)) || start.gbif.has(sp.gbifKey)) return "start-list";
  if (seen.latin.has(normalize(sp.name)) || seen.gbif.has(sp.gbifKey)) return "duplicate";
  return latinSource ? null : "no-source";
}

/** Keeps the sources that are set; a value without a source has no key (catalog-seed-format, "Sources"). */
export function withSources(
  entries: Record<string, SeedSource | readonly SeedSource[] | null>,
): SourceMap {
  return Object.fromEntries(
    Object.entries(entries).filter(
      (entry): entry is [string, SeedSource | readonly SeedSource[]] => entry[1] !== null,
    ),
  );
}

const valueOf = (s: Sourced | null): string | null => (s ? s.value : null);
const sourceOf = (s: Sourced | null): SeedSource | null => (s ? s.source : null);

/** The species row of a candidate: its names, its family, its German and English names and its synonyms. */
export function speciesRowOf(
  c: Candidate,
  verified: ReadonlyMap<string, string>,
  taken: Set<string>,
): { readonly row: SeedRow; readonly synonymDrops: readonly SynonymDrop[] } {
  const syn = synonymsOf(c, verified, taken);
  const gbifSource = c.gbif ? gbifRecordSource(c.gbif.key, c.gbif.day) : null;
  const de = sourced(c.sp.de);
  const en = sourced(c.sp.en);
  const family = sourced(c.sp.familyDe);
  const familyLatin = gbifSource ? c.sp.family : null;
  const row: SeedRow = {
    kind: "species",
    latin: c.latin,
    species: null,
    cultivar: null,
    tradeNames: [],
    german: valueOf(de),
    english: valueOf(en),
    familyLatin,
    familyGerman: valueOf(family),
    synonyms: syn.names,
    gbifAcceptedKey: c.gbif ? c.gbif.key : null,
    sources: withSources({
      latin: c.latinSource,
      gbifAcceptedKey: gbifSource,
      familyLatin: familyLatin ? gbifSource : null,
      synonyms: syn.sources.length > 0 ? syn.sources : null,
      german: sourceOf(de),
      english: sourceOf(en),
      familyGerman: sourceOf(family),
    }),
  };
  return { row, synonymDrops: syn.dropped };
}
