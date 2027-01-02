// What a species read knows about a cultivar entry (FR-VAR-01, US-VAR-01). Absent or empty on a species.
import type { ProvenanceSource } from "../sources/types";

/** The species a cultivar entry belongs to. */
export interface ParentSpecies {
  readonly id: string;
  readonly latinName: string;
}

/** A trade name with the source that states it (FR-BES-29): the link, the license and the day of that source. */
export interface TradeNameSource {
  readonly name: string;
  readonly source: ProvenanceSource;
  readonly link: string;
  readonly license: string;
  /** The day the source was read, `YYYY-MM-DD`. */
  readonly retrievedOn: string;
}

/** A trade name of a species as the review reads it, with its source when it has one (US-VAR-01). */
export interface TradeNameRecord {
  readonly speciesId: string;
  readonly name: string;
  /** The source without the name; `null` when the trade name has none (a trade name of a rename has lost its source). */
  readonly source: Omit<TradeNameSource, "name"> | null;
}

export interface CultivarFacts {
  /** The approved species of a cultivar entry; `null` when it has none (a proposal, or the species is not approved). */
  readonly parentSpecies?: ParentSpecies | null;
  /** The names a cultivar entry is also sold under: trade names and the synonyms of a keeper's proposal. */
  readonly tradeNames?: readonly string[];
  /** The trade names that have a source, ordered by name; a trade name without one is in `tradeNames` only (US-VAR-01). */
  readonly tradeNameSources?: readonly TradeNameSource[];
  /** The names of the entries that were merged into this one, the earliest merge first (US-VAR-03). */
  readonly formerNames?: readonly string[];
}
