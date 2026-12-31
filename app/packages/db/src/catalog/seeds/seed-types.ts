// Types and constants of the versioned catalog seeds (US-BES-12, DM-BES-01, DM-BES-06). The format is the contract in
// docs/guides/reference/catalog-seed-format.md; the check and the runner read the same types.

/** The one format version the check and the runner read ("Top-level object"). */
export const SEED_FORMAT = 1;

/** Licenses a seed value may carry: the list of `core` (FR-BES-20, ATTRIBUTE_LICENSES). */
export const SEED_LICENSES: readonly string[] = [
  "CC0-1.0",
  "CC-BY-4.0",
  "CC-BY-SA-4.0",
  "CC-BY-SA-3.0",
];

/** The license of a cited source (FR-BES-29, ADR 0026): names and short facts with a link and a day, no text, no pictures. */
export const FACTS_ONLY_LICENSE = "facts-only";

/** The E-25 sources (ADR 0026, items 1 to 3): the only sources of species rows and care rows. */
export const E25_SOURCES = ["gbif", "wikidata", "wikipedia"] as const;

/**
 * The cited kinds (FR-BES-28, ADR 0026, issue 3439): cultivar entries only, with facts-only. A shop only proves that a
 * trade name is in use, so a shop is a source of a trade name and of no other value.
 */
export const CITED_SOURCES = [
  "patent",
  "register",
  "garden",
  "university",
  "society",
  "shop",
] as const;

/**
 * Hosts a source URL may have, per source: exactly the hosts the data uses (the catalog-seed-format document,
 * "Sources"). A kind with an empty list has no host yet, so a row that cites it is refused until its host is added.
 */
export const SEED_SOURCE_HOSTS = {
  gbif: ["gbif.org", "www.gbif.org", "api.gbif.org"],
  wikidata: ["wikidata.org", "www.wikidata.org"],
  wikipedia: ["de.wikipedia.org", "en.wikipedia.org", "commons.wikimedia.org"],
  patent: [],
  register: [],
  garden: [],
  university: ["plants.ces.ncsu.edu"],
  society: [],
  shop: [],
} as const;

export type SeedSourceName = keyof typeof SEED_SOURCE_HOSTS;

/** Keys of a row, in the order of the format document. Every row has every key. */
export const ROW_KEYS = [
  "kind",
  "latin",
  "species",
  "cultivar",
  "tradeNames",
  "german",
  "english",
  "familyLatin",
  "familyGerman",
  "synonyms",
  "gbifAcceptedKey",
  "sources",
] as const;

/** Values with one source object each. */
export const SINGLE_VALUE_KEYS = [
  "german",
  "english",
  "familyLatin",
  "familyGerman",
  "gbifAcceptedKey",
] as const;

/** Values with a list of source objects, each with the `items` it states. */
export const LIST_VALUE_KEYS = ["synonyms", "tradeNames"] as const;

/** One source of a value (DM-BES-06): the page or record that states it, its license and the day it was read. */
export interface SeedSource {
  readonly source: SeedSourceName;
  readonly url: string;
  readonly license: string;
  readonly retrievedOn: string;
}

/** A source of a list value: the items of the list that it states. */
export interface SeedListSource extends SeedSource {
  readonly items: readonly string[];
}

/** The sources of a row: one per set value; a list value has an array. Unset values have no key. */
export interface SeedSources {
  readonly latin: SeedSource;
  readonly german?: SeedSource;
  readonly english?: SeedSource;
  readonly familyLatin?: SeedSource;
  readonly familyGerman?: SeedSource;
  readonly gbifAcceptedKey?: SeedSource;
  readonly synonyms?: readonly SeedListSource[];
  readonly tradeNames?: readonly SeedListSource[];
}

/** One catalog entry of a seed file: a species or a cultivar (DM-BES-01). */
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
  readonly sources: SeedSources;
}

/** A seed file that passed the row checks: its version, its checksum and its rows. */
export interface SeedFile {
  readonly name: string;
  readonly version: number;
  readonly checksum: string;
  readonly rows: readonly SeedRow[];
}

/** One finding of the check: the file, the 1-based row (null for the file itself), the rule and the message. */
export interface SeedIssue {
  readonly file: string;
  readonly row: number | null;
  readonly rule: string;
  readonly message: string;
}
