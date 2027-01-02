// Fill the catalog once from open sources (US-BES-12, E-25). Ports only; the adapters (tables for the source snapshots
// DM-BES-05 and the field provenance DM-BES-06) come with the next cut. Foreign requests run only in the job (FR-BES-18).
import type { SourceName } from "../../kernel";

export const FILL_SOURCES = ["gbif", "wikidata", "wikipedia"] as const;
export type FillSource = Extract<SourceName, (typeof FILL_SOURCES)[number]>;

/**
 * The cited kinds of a cultivar row (FR-BES-29, ADR 0026, issue 3439): the seed files name them with a link and a retrieval
 * day. The fill job never fetches them, so they are not in FILL_SOURCES.
 */
type CitedSource = "patent" | "register" | "garden" | "university" | "society" | "shop";

/** What a catalog field can cite: the fill job's sources and the cited kinds of the seed files (FR-BES-25). */
export type ProvenanceSource = FillSource | CitedSource;

/**
 * License per source as the source states it (E-25, decided 2026-12-27, ADR 0026): the GBIF Backbone is CC BY 4.0 (the only
 * GBIF request here is the species match, which is the backbone), Wikidata CC0 1.0, Wikipedia text CC BY-SA 4.0 (attribution
 * and share-alike apply when the text is shown).
 */
export const SOURCE_LICENSE: Readonly<Record<FillSource, string>> = {
  gbif: "CC-BY-4.0",
  wikidata: "CC0-1.0",
  wikipedia: "CC-BY-SA-4.0",
};

/** DM-BES-05: the raw answer of one source for one species, kept unchanged so conversions can be repeated. */
export interface SourceSnapshot {
  readonly speciesId: string;
  readonly source: FillSource;
  /** Identifier at the source (GBIF usage key, Wikidata item); `null` when the source has no hit. */
  readonly sourceId: string | null;
  readonly retrievedAt: string;
  readonly link: string;
  readonly license: string;
  /** `null` = the source answered "no hit" (kept, so the job does not ask again, P-08). */
  readonly raw: unknown;
}

/** Catalog fields the open sources can fill; the others stay "unknown" and go to the gap list (US-BES-13). */
export const FILLABLE_FIELDS = ["familyLatin", "germanName", "botanicalStory"] as const;
export const FILLABLE_FIELD_FAMILY_LATIN = "familyLatin";
export const FILLABLE_FIELD_GERMAN_NAME = "germanName";
export type FillableField = (typeof FILLABLE_FIELDS)[number];

/** DM-BES-06: a value with its origin. Origin is always `source` here; the date is the retrieval date. */
export interface FieldValue {
  readonly field: FillableField;
  readonly value: string;
  readonly origin: "source";
  readonly source: FillSource;
  readonly link: string;
  readonly license: string;
  readonly retrievedAt: string;
  /** Another source gave a different value; the first-ranked one was taken (FR-BES-17, US-BES-16). */
  readonly disputed: boolean;
}

/** A species with gaps. Values already set are never overwritten (reviewed values included, FR-BES-19). */
export interface FillCandidate {
  readonly id: string;
  readonly latinName: string;
  readonly empty: readonly FillableField[];
}

export interface CatalogFillStore {
  /** Approved species with at least one empty fillable field and no snapshot of every source yet. */
  candidates(): Promise<readonly FillCandidate[]>;
  /** Stores the snapshots and fills only the still-empty fields in one step (no partial state). */
  record(
    speciesId: string,
    snapshots: readonly SourceSnapshot[],
    values: readonly FieldValue[],
  ): Promise<void>;
}

export const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
