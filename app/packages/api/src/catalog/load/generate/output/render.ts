// Stage 6, output (TE-12, #2967): the normalized catalog (JSON, schema catalog-normalized/1) and the report (JSON; the markdown
// for reading is in render-markdown.ts). Both are written as text; the writer of the seed file (#2968) reads the normalized catalog.
import type { Collected, CollectSkip, ListPage } from "../collect/collect.ts";
import type { ItemRef } from "../collect/wikidata.ts";
import type { PoolRun } from "../pool/cap.ts";
import type { MatchRun, Skip } from "../resolve/match.ts";
import type { CultivarRun } from "../resolve/cultivars.ts";
import type {
  CultivarOut,
  Deduped,
  FoldRecord,
  SpeciesRow,
  StartDuplicate,
} from "../rows/row-types.ts";
import {
  countBy,
  familyBySource,
  namesByKey,
  speciesByListing,
  weakLinks,
} from "./report-counts.ts";
import type { FamilyBySource, WeakLink } from "./report-counts.ts";

export const NORMALIZED_SCHEMA = "catalog-normalized/1";
export const REPORT_SCHEMA = "catalog-generate-report/1";

export interface NormalizedCatalog {
  readonly schema: typeof NORMALIZED_SCHEMA;
  readonly generatedAt: string;
  readonly species: readonly SpeciesRow[];
  readonly cultivars: readonly CultivarOut[];
}

export interface GenerateReport {
  readonly schema: typeof REPORT_SCHEMA;
  readonly generatedAt: string;
  readonly houseplant: ItemRef;
  readonly lists: readonly ListPage[];
  readonly counts: {
    readonly candidates: number;
    readonly collectSkipped: number;
    readonly matched: number;
    readonly speciesRows: number;
    readonly synonymsFolded: number;
    readonly sameNameKeyFolded: number;
    readonly duplicatesOfStart: number;
    readonly startListNames: number;
    readonly startListMatched: number;
    readonly cultivarsExamined: number;
    readonly cultivarRows: number;
    readonly cultivarFolded: number;
    readonly cultivarUnlinked: number;
  };
  /** The pool cap (US-POK-02): the limit, the species counts (the unit of the limit), the names and the tiers; the cut species are in catalog-cut-off.json. */
  readonly pool: {
    readonly limit: number;
    readonly eligible: number;
    readonly startDuplicates: number;
    readonly keptSpecies: number;
    readonly cutSpecies: number;
    readonly keptNames: number;
    readonly tiers: PoolRun["tiers"];
  };
  readonly skippedByReason: Readonly<Record<string, number>>;
  readonly skipped: readonly Skip[];
  readonly unresolved: readonly string[];
  readonly collectSkipped: readonly CollectSkip[];
  readonly collectSkippedByReason: Readonly<Record<string, number>>;
  readonly cultivarSkippedByReason: Readonly<Record<string, number>>;
  readonly cultivarsByLink: Readonly<Record<string, number>>;
  readonly weakLinks: readonly WeakLink[];
  readonly familyBySource: FamilyBySource;
  readonly speciesByListing: Readonly<Record<string, number>>;
  readonly synonymsFolded: readonly FoldRecord[];
  readonly duplicatesOfStart: readonly StartDuplicate[];
  readonly cultivarUnlinked: readonly string[];
}

export interface ReportInput {
  readonly generatedAt: string;
  readonly collected: Collected;
  readonly match: MatchRun;
  readonly pool: PoolRun;
  readonly startMatch: MatchRun;
  readonly startListNames: number;
  readonly cultivars: CultivarRun;
  readonly deduped: Deduped;
}

export function normalizedCatalog(input: ReportInput): NormalizedCatalog {
  return {
    schema: NORMALIZED_SCHEMA,
    generatedAt: input.generatedAt,
    species: input.deduped.species,
    cultivars: input.deduped.cultivars,
  };
}

export function buildReport(input: ReportInput): GenerateReport {
  const { deduped, match, cultivars, collected, pool } = input;
  return {
    schema: REPORT_SCHEMA,
    generatedAt: input.generatedAt,
    houseplant: collected.houseplant,
    lists: collected.lists,
    pool: {
      limit: pool.limit,
      eligible: pool.eligible,
      startDuplicates: pool.startDuplicates,
      keptSpecies: pool.keptSpecies,
      cutSpecies: pool.cut.length,
      keptNames: pool.kept.length,
      tiers: pool.tiers,
    },
    counts: {
      candidates: collected.candidates.length,
      collectSkipped: collected.skipped.length,
      matched: match.matched.length,
      speciesRows: deduped.species.length,
      synonymsFolded: deduped.folded.filter((f) => f.reason === "same-gbif-key").length,
      sameNameKeyFolded: deduped.folded.filter((f) => f.reason === "same-name-key").length,
      duplicatesOfStart: deduped.duplicatesOfStart.length,
      startListNames: input.startListNames,
      startListMatched: input.startMatch.matched.length,
      cultivarsExamined: cultivars.examined,
      cultivarRows: deduped.cultivars.length,
      cultivarFolded: deduped.cultivarFolded.length,
      cultivarUnlinked: deduped.cultivarUnlinked.length,
    },
    skippedByReason: countBy(match.skipped, (s) => s.reason),
    skipped: match.skipped,
    unresolved: match.skipped.filter((s) => s.reason === "unresolved").map((s) => s.candidate),
    collectSkipped: collected.skipped,
    collectSkippedByReason: countBy(collected.skipped, (s) => s.reason),
    cultivarSkippedByReason: countBy(cultivars.skipped, (s) => s.reason),
    cultivarsByLink: countBy(deduped.cultivars, (c) => c.link),
    weakLinks: weakLinks(deduped.cultivars, namesByKey(input.match.matched)),
    familyBySource: familyBySource(deduped.species),
    speciesByListing: speciesByListing(deduped.species),
    synonymsFolded: deduped.folded,
    duplicatesOfStart: deduped.duplicatesOfStart,
    cultivarUnlinked: deduped.cultivarUnlinked,
  };
}
