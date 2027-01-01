// What a species read knows about a cultivar entry (FR-VAR-01, US-VAR-01). Absent or empty on a species.

/** The species a cultivar entry belongs to. */
export interface ParentSpecies {
  readonly id: string;
  readonly latinName: string;
}

export interface CultivarFacts {
  /** The approved species of a cultivar entry; `null` when it has none (a proposal, or the species is not approved). */
  readonly parentSpecies?: ParentSpecies | null;
  /** The names a cultivar entry is also sold under: trade names and the synonyms of a keeper's proposal. */
  readonly tradeNames?: readonly string[];
  /** The names of the entries that were merged into this one, the earliest merge first (US-VAR-03). */
  readonly formerNames?: readonly string[];
}
