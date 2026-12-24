// Taxonomy tree of the Pokédex (US-POK-03): built by a background job, never written by hand (FR-POK-03). Every value
// names its source (P-08); what no source gave stays `null` and is shown as "unbekannt".
import type { ErrorCode, Provenance } from "../../kernel";

/** Order, family and genus of a species from OpenTree; `order` and `family` are `null` when the lineage has none. */
export interface TaxonLineage {
  readonly ottId: number;
  /** Current name; differs from the catalog name for a renamed genus (Sansevieria -> Dracaena). */
  readonly acceptedName: string;
  readonly genus: string;
  readonly family: string | null;
  readonly order: string | null;
  readonly provenance: Provenance;
}

/** Wikipedia summary (de, else en: text and image then both come from the English article). */
export interface TaxonText {
  readonly language: "de" | "en";
  /** At most 2 sentences and 240 characters at a sentence boundary; `null` when no such text exists. */
  readonly text: string | null;
  readonly imageUrl: string | null;
  readonly pageUrl: string;
  readonly provenance: Provenance;
}

/**
 * The free licenses a stored catalog picture may carry (US-POK-03): the four of the researched attributes. The set is the
 * check of the table `taxon_image` too; any other license stays unknown and the picture is not stored (P-08).
 */
export const IMAGE_LICENSES = ["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-SA-3.0"] as const;
export type ImageLicense = (typeof IMAGE_LICENSES)[number];

/** What a card shows under a catalog picture (SG-PHOTO-03): the Commons file page, the license and the author. */
export interface PictureCredit {
  /** The file page on Commons, a page a keeper can read (SG-PHOTO-04). */
  readonly fileUrl: string;
  readonly license: ImageLicense;
  /** `null` = the file page names no author we can show (P-08); the link leads to it. */
  readonly author: string | null;
}

/** A catalog picture with its credit, found by the backfill (US-POK-03); stored apart from the replaced tree. */
export interface TaxonImage extends PictureCredit {
  /** Name as the catalog writes it: the key of the row, like `Taxon.latinName`. */
  readonly latinName: string;
  /** The original on `upload.wikimedia.org`. */
  readonly imageUrl: string;
  /** ISO timestamp of the retrieval. */
  readonly retrievedAt: string;
}

/** A catalog name without a stored picture and the name to ask Wikipedia for (the accepted name of the tree, else the same). */
export interface ImageCandidate {
  readonly latinName: string;
  readonly lookupName: string;
}

export interface TaxonImageStore {
  /** Of the catalog names those without a stored picture, in the order given. */
  missing(latinNames: readonly string[]): Promise<readonly ImageCandidate[]>;
  /** Stores one picture at once (never one transaction at the end); a species that has one keeps it. */
  save(image: TaxonImage): Promise<void>;
}

export interface GenusCount {
  readonly value: number;
  readonly provenance: Provenance;
}

/** IUCN Red List categories shown in the app; any other value of a source is treated as unknown (P-08). */
export const IUCN_CATEGORIES = ["LC", "NT", "VU", "EN", "CR", "EW", "EX", "DD"] as const;
export type IucnCategory = (typeof IUCN_CATEGORIES)[number];

/** Rarity in nature (US-POK-13): each value names its source and retrieval date; `null` = unknown, never estimated. */
export interface NatureRarity {
  readonly iucn: { readonly category: IucnCategory; readonly provenance: Provenance } | null;
  /** GBIF occurrence records of the species; 0 counts as unknown. */
  readonly occurrences: { readonly count: number; readonly provenance: Provenance } | null;
  /** GBIF species key of the exact match (the card links gbif.org/species/<key> by it); `null` = no key, never guessed. */
  readonly gbifKey: number | null;
}

export interface Taxon {
  /** Name as the catalog writes it: the key of the row. */
  readonly latinName: string;
  readonly lineage: TaxonLineage;
  readonly text: TaxonText | null;
  /** Accepted species of the genus (GBIF); `null` also for a count of 0 (= unknown). */
  readonly genusSpeciesCount: GenusCount | null;
  readonly natureRarity: NatureRarity;
}

export type FailureReason = Extract<
  ErrorCode,
  "taxonomy.no_match" | "taxonomy.not_species" | "taxonomy.lineage_missing"
>;

/** A species that could not be resolved: listed with its reason, never dropped silently (P-10). */
export interface TaxonFailure {
  readonly latinName: string;
  readonly reason: FailureReason;
}

export interface TaxonomyBuild {
  /** Fingerprint of the catalog names the build came from; equal fingerprint = nothing to do. */
  readonly fingerprint: string;
  readonly builtAt: string;
  readonly taxa: readonly Taxon[];
  readonly failures: readonly TaxonFailure[];
}

/** The tree is replaced as a whole and atomically: after a failed build the previous good tree stays (US-POK-03). */
export interface TaxonomyStore {
  /** Fingerprint of the stored tree; `null` when there is none yet. */
  fingerprint(): Promise<string | null>;
  replace(build: TaxonomyBuild): Promise<void>;
}

/** Synonyms per catalog Latin name: the other names the catalog holds for the same species (US-POK-03). */
export type SynonymMap = ReadonlyMap<string, readonly string[]>;

/** Latin species names of the approved catalog (cultivars and species without epithet excluded). */
export interface CatalogNames {
  latinNames(): Promise<readonly string[]>;
  /**
   * The synonyms of the catalog names (US-POK-03): the build looks a name up under them when OpenTree does not know the
   * catalog name. Optional: a source without it gives no fallback, and the names alone decide the fingerprint.
   */
  synonymsOf?(): Promise<SynonymMap>;
}

/** Reads a path out of unknown JSON; `undefined` when any step is missing. */
export function dig(data: unknown, ...path: readonly (string | number)[]): unknown {
  let node: unknown = data;
  for (const key of path) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string | number, unknown>)[key];
  }
  return node;
}

export const asText = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v : null;
