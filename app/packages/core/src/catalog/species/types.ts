// Species catalog (US-BES-01, DM-BES-01). Ports for persistence; adapters live in `db` (AB-1).
import type { ProvenanceSource } from "../sources/types";
import type { ReviewStatus } from "../types";
import type { CultivarFacts } from "./link-types";

/** What a species is measured by (DM-BES-01, FR-BES-22: the leaf length, in cm, of the longest fully grown leaf). */
export const GROWTH_MEASURES = [
  "height",
  "rosette_diameter",
  "shoot_length",
  "leaf_length",
] as const;
export type GrowthMeasure = (typeof GROWTH_MEASURES)[number];

/** Limits are assumptions (starting values), except difficulty 1–3 and default level 2–4 from DM-BES-01. */
export const SPECIES_LIMITS = {
  difficulty: { min: 1, max: 3 },
  standardLevel: { min: 2, max: 4 },
  lightDemandLux: { min: 1, max: 200_000 },
  name: { min: 2, max: 120 },
  short: { min: 1, max: 200 },
  lang: { min: 1, max: 1000 },
  synonyms: 20,
} as const;

/** `trade`: a name a cultivar entry is also sold under (US-VAR-01). */
export type NameField = "latin" | "german" | "english" | "synonym" | "trade";

/** A name of the species with a key for search and duplicate check. */
export interface SpeciesName {
  readonly field: NameField;
  readonly display: string;
  readonly norm: string;
}

/** All details the creator provides; `null` means "unknown" (P-08). */
export interface SpeciesValues {
  readonly latinName: string;
  readonly genus: string;
  readonly epithet: string | null;
  readonly cultivar: string | null;
  readonly germanName: string | null;
  readonly englishName: string | null;
  readonly synonyms: readonly string[];
  readonly familyGerman: string | null;
  readonly familyLatin: string | null;
  /** Difficulty 1–3, default level 2–4 and lux need: `null` = unknown, never a starting value (P-08, US-BES-12). */
  readonly difficulty: number | null;
  readonly standardLevel: number | null;
  readonly lightDemandLux: number | null;
  /**
   * C3 plant with a soft leaf ("sun-loving"): the zone derivation never promotes it automatically (US-LIC-01).
   * `null` = unknown (DM-BES-01, P-08); the soft-leaf rule does not apply then.
   */
  readonly softLeaf: boolean | null;
  /** Month-day `MM-DD`; both or none. */
  readonly dormancyFrom: string | null;
  readonly dormancyUntil: string | null;
  readonly locationHint: string | null;
  /**
   * Growth measure, etiolation signs and success criteria: `null` = unknown (P-08, #1005). A proposal fills them
   * (FR-BES-05); the operator batch and the dev seed leave them unknown instead of writing a generic text.
   */
  readonly growthMeasure: GrowthMeasure | null;
  readonly etiolationSigns: string | null;
  readonly wateringHint: string | null;
  readonly substrate: string | null;
  readonly pruning: string | null;
  readonly growthHacks: string | null;
  readonly successCriteria: string | null;
  readonly botanicalStory: string | null;
  readonly source: string | null;
}

export interface Species extends SpeciesValues, CultivarFacts {
  readonly id: string;
  readonly reviewStatus: ReviewStatus;
  readonly createdBy: "operator" | "reviewer" | "user";
  /** The caller created the species. */
  readonly own: boolean;
  readonly version: number;
  /** Why a reviewer rejected the proposal; only its creator gets it (FR-BES-11, US-BES-10). */
  readonly reviewReason?: string | null;
}

export interface SpeciesHit extends Species {
  /** What the search matched the species on; `null` for an empty search. */
  readonly hit: { readonly field: NameField; readonly display: string } | null;
}

export type SpeciesCreation = { readonly kind: "fresh" | "duplicate"; readonly value: Species };

/** An approved species with its normalized Latin name, a candidate of the near-spelling hint (Q-164). */
export interface LatinCandidate {
  readonly id: string;
  readonly latinName: string;
  readonly norm: string;
}

/**
 * The answer of a species search: the shown hits (at most the cap of the search, FR-BES-24) and whether more species
 * match. `more` counts only what the account may see (P-05).
 */
export interface SpeciesSearch {
  readonly species: readonly SpeciesHit[];
  readonly more: boolean;
}

/** One part of the species search: the shown hits, whether more match, and the cursor of the next part (FR-BES-24). */
export interface SpeciesSearchPage extends SpeciesSearch {
  /** Opaque cursor for the next part (`after`); `null` on the last part (`more` is then false). */
  readonly next: string | null;
}

/** Where a species search resumes: the species after this Latin name and ID in the order of the search (FR-BES-24). */
export interface SpeciesPosition {
  readonly latinName: string;
  readonly id: string;
}

/**
 * What a species search keeps and where it starts (FR-BES-24): the species of one difficulty, the own ones (the creator's
 * proposals and what the account proposed and got approved), the ones the account has no active specimen of, and the part
 * after `after`. The store applies all of them over all visible species, never over a cut list.
 */
export interface SpeciesSearchOptions {
  readonly difficulty?: number | undefined;
  readonly own?: boolean | undefined;
  readonly uncaught?: boolean | undefined;
  readonly after?: SpeciesPosition | undefined;
}

/** The source of one catalog field and its page (FR-BES-25, FR-BES-29): the source line and the credit of the story. */
export type FieldSource = {
  readonly field: string;
  readonly source: ProvenanceSource;
  readonly link: string;
};

/** Read port of the field sources of a species; only species the account may read (row rule, P-04). */
export interface SpeciesSourcesStore {
  fieldSources(userId: string, speciesId: string): Promise<readonly FieldSource[]>;
}

/**
 * Persistence port. All calls apply to the account `userId` and return only what it may see
 * (own proposals and approved species, FR-BES-11); the adapter additionally enforces this via row rule.
 */
export interface SpeciesStore {
  /**
   * `norm`: normalized search text, `null` lists all visible species. One part of at most the cap, in the order of the
   * Latin name and the ID; `options.after` is the last species of the part before. `more` says if others match.
   */
  search(
    userId: string,
    norm: string | null,
    options?: SpeciesSearchOptions,
  ): Promise<SpeciesSearch>;
  /**
   * The visible species with a name (Latin, German, English or synonym) that equals `norm` as a whole, with no cap:
   * an exact match beyond the cap of `search` is found too (FR-BES-24). Same visibility, same hit as `search`.
   */
  exact(userId: string, norm: string): Promise<readonly SpeciesHit[]>;
  find(userId: string, id: string): Promise<Species | null>;
  /** `find` for many IDs in one step (NFR-12): one result per ID in the same order, `null` where `find` gives `null`. */
  findMany(userId: string, ids: readonly string[]): Promise<readonly (Species | null)[]>;
  mergedEntry?(userId: string, id: string): Promise<string | null>; // US-VAR-03: merged into, else null
  /** Like `find`, but a reviewer also gets foreign open proposals to judge them (US-BES-10). Others: as `find`. */
  findForReview(userId: string, id: string): Promise<Species | null>;
  /**
   * Checks duplicates among the visible species and creates species, names and review case (`proposal`) in one
   * step (FR-BES-03: no partial state). With a duplicate nothing is written.
   */
  create(
    userId: string,
    values: SpeciesValues,
    names: readonly SpeciesName[],
  ): Promise<SpeciesCreation>;
  /**
   * Puts a rejected proposal of the caller back into the review queue, in place: same id, new values and names, the
   * rejected values kept as history (US-BES-10, Q-166). A duplicate of another visible species is `duplicate` and
   * nothing changes. `not_found`, `not_rejected` and `not_yours` refuse with nothing written.
   */
  repropose(
    userId: string,
    id: string,
    values: SpeciesValues,
    names: readonly SpeciesName[],
  ): Promise<SpeciesCreation | "not_found" | "not_rejected" | "not_yours">;
  /**
   * Approved species whose normalized Latin name is between `minLength` and `maxLength` characters long (Q-164). No
   * cap: the candidates of the near-spelling hint are all of them. The adapter only narrows by length; the edit
   * distance is computed by the caller (pure, `editDistanceWithin`).
   */
  latinCandidates(
    userId: string,
    minLength: number,
    maxLength: number,
  ): Promise<readonly LatinCandidate[]>;
}
