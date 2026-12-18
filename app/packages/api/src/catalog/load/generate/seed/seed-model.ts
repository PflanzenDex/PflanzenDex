// US-BES-12, round 6 (#2968): the row and report types of the seed writer, shared by the builder, the cache reader and the CLI.
import type { SpeciesRow } from "../rows/row-types.ts";
import type { SeedSource } from "./seed-sources.ts";

/** The sources of one row: one object per set single value, one array per set list value (catalog-seed-format, "Sources"). */
export type SourceMap = Record<string, SeedSource | readonly SeedSource[]>;

/** One row of a seed file, with the keys in the order of V001. */
export interface SeedRow {
  readonly kind: "species" | "cultivar";
  readonly latin: string;
  readonly species: string | null;
  readonly cultivar: string | null;
  readonly tradeNames: readonly string[];
  readonly german: string | null;
  readonly english: string | null;
  readonly familyLatin: string | null;
  readonly familyGerman: string | null;
  readonly synonyms: readonly string[];
  readonly gbifAcceptedKey: number | null;
  readonly sources: SourceMap;
}

/** A row of the start list (V001) as far as the writer needs it: its names and its GBIF key. */
export interface StartRow {
  readonly latin: string;
  readonly gbifAcceptedKey: number | null;
  readonly synonyms: readonly string[];
}

/**
 * Why a candidate is left out. "weak-link": a cultivar that only a line of its species' article names; the owner decided on
 * 2026-12-18 that the seed leaves these out (the link is line-level, see resolve/cultivars.ts).
 */
export type DropReason =
  | "start-list"
  | "not-binomial"
  | "no-source"
  | "duplicate"
  | "species-not-in-seeds"
  | "name-mismatch"
  | "cultivar-name"
  | "weak-link";

export type SynonymReason = "not-binomial" | "unverified" | "row-name";

/** A candidate that the writer leaves out, with the reason (P-10: nothing disappears silently). */
export interface Dropped {
  readonly name: string;
  readonly reason: DropReason;
}

/** A synonym of a species that the writer leaves out, with the reason. */
export interface SynonymDrop {
  readonly species: string;
  readonly synonym: string;
  readonly reason: SynonymReason;
}

export interface SeedBuildReport {
  readonly species: number;
  readonly cultivars: number;
  readonly synonyms: number;
  /** Species of the pool that the start list already holds: they are not repeated in the seed. */
  readonly startDuplicates: readonly Dropped[];
  readonly dropped: readonly Dropped[];
  /** The number of `dropped` entries per reason, so the report states how many weak links it left out and why. */
  readonly droppedByReason: Readonly<Record<string, number>>;
  readonly synonymsDropped: readonly SynonymDrop[];
}

export interface SeedBuild {
  readonly rows: readonly SeedRow[];
  readonly report: SeedBuildReport;
}

/** The key of a verified synonym record: the accepted key and the synonym text (never a name alone). */
export function synonymKey(gbifKey: number, synonym: string): string {
  return `${gbifKey}|${synonym}`;
}

/** The GBIF accepted key of a species and the day its GBIF record was read. */
export interface GbifRecord {
  readonly key: number;
  readonly day: string;
}

/** A species that passed the screen: its Latin name, its GBIF record and the source of its Latin name. */
export interface Candidate {
  readonly sp: SpeciesRow;
  readonly latin: string;
  readonly gbif: GbifRecord | null;
  readonly latinSource: SeedSource;
}
