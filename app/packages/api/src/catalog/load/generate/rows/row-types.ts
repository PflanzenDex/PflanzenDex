// The rows of stage 5 (TE-12, #2967): the types that dedupe.ts and cultivar-rows.ts write and the output renders.
import type { Listing } from "../collect/listing.ts";
import type { CultivarLink } from "../resolve/cultivars.ts";
import type { Cited, RowNames } from "../resolve/names.ts";
import type { Matched } from "../resolve/match.ts";

/** A matched species with its names. */
export interface Enriched {
  readonly matched: Matched;
  readonly names: RowNames;
}

/** The identities the start list already holds: GBIF accepted keys and name keys of its rows. */
export interface StartKeys {
  readonly gbifKeys: ReadonlySet<number>;
  readonly nameKeys: ReadonlySet<string>;
}

export interface SpeciesRow {
  readonly nameKey: string;
  readonly gbifKey: number;
  /** The GBIF accepted canonical name (genus and epithet). */
  readonly name: string;
  readonly family: string | null;
  readonly familyDe: Cited | null;
  readonly de: Cited | null;
  readonly en: Cited | null;
  readonly sources: readonly Cited[];
  /** Candidate names of this species that GBIF folds into the accepted name (synonyms, spelling variants). */
  readonly synonyms: readonly string[];
  /** The collect sources that list the species (lists, categories, Wikidata items), each with its role (the scope rule). */
  readonly listedBy: readonly Listing[];
}

export interface CultivarOut {
  readonly nameKey: string;
  readonly name: string;
  /** The GBIF accepted usage key of the species this cultivar belongs to (the species link). */
  readonly speciesKey: number;
  /** The Wikidata item, or null when only a Wikipedia article names the cultivar. */
  readonly wikidataId: string | null;
  readonly de: Cited | null;
  readonly en: Cited | null;
  readonly sources: readonly Cited[];
  readonly marker: string;
  /** How the cultivar is tied to its species (weak: "species-article"; see resolve/cultivars.ts). */
  readonly link: CultivarLink;
  /** The collect sources of its species: a cultivar enters the output only through a listed species. */
  readonly listedBy: readonly Listing[];
}

export interface FoldRecord {
  readonly target: string;
  readonly folded: string;
  readonly reason: "same-gbif-key" | "same-name-key";
}

export interface StartDuplicate {
  readonly name: string;
  readonly gbifKey: number;
  readonly candidates: readonly string[];
  readonly via: "gbif-key" | "name-key";
}

export interface Deduped {
  readonly species: readonly SpeciesRow[];
  readonly cultivars: readonly CultivarOut[];
  readonly folded: readonly FoldRecord[];
  readonly duplicatesOfStart: readonly StartDuplicate[];
  readonly cultivarFolded: readonly FoldRecord[];
  /** Cultivars whose species is not in the output nor in the start list: recorded, not written. */
  readonly cultivarUnlinked: readonly string[];
}
