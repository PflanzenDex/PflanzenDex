// Discover suggestions (US-ENT-01): derived on every request from the catalog tree, the ownership and the wishes; nothing
// is stored (P-01, NFR-04). Unknown values stay `null`, the interface shows "unbekannt" (P-08).
import type { OwnershipDependencies, PictureCredit, TaxonCardSource } from "../../pokedex";
import type { AttributeFact, AttributeSource, SuggestionAttributes } from "../attributes";

export type { AttributeSource, SuggestionAttributes };
import type { WishStore, ZoneStockSource } from "../../wishlist";
import { FIRST_ADULT_ZONE } from "../../light";

/** Starting value of the deck size (DM-ENT-03, assumption, readjustable). */
export const DECK_SIZE = 10;

/** Starting value of the exploration cards per deck (DM-ENT-03, US-ENT-06, assumption, readjustable). */
export const EXPLORATION_PER_DECK = 2;

/** The largest deck number a request may name (US-ENT-01); the API refuses a larger one (assumption, starting value). */
export const DECK_NUMBER_MAX = 1000;

/** The light zones a deck can be filtered to (US-ENT-07): from the first adult zone of light up to the top zone. */
export const ZONE_FILTER_MIN = FIRST_ADULT_ZONE;
/** The top zone of the default light zones (four zones, `ZONE_DEFAULT`); no core constant names it, so it is a literal. */
export const ZONE_FILTER_MAX = 4;

export interface Suggestion {
  /** Latin name of the species. */
  readonly species: string;
  readonly germanName: string | null;
  readonly summary: string | null;
  /** Language of `summary` (WCAG 3.1.2); `null` = unknown, then no `lang` is claimed. */
  readonly summaryLanguage: "de" | "en" | null;
  readonly family: string | null;
  /** Target light zone 2 to 4 of the catalog; `null` = unknown. */
  readonly lightZone: number | null;
  /** 1 to 3; `null` = unknown. */
  readonly difficulty: number | null;
  /** Link to the image only (P-05); `null` = no image known. */
  readonly imageUrl: string | null;
  /** Source, license and author of the picture (US-POK-03, SG-PHOTO-03); `null` or absent = none known. */
  readonly imageCredit?: PictureCredit | null;
  /** Source of text and image (Wikipedia, CC BY-SA, FR-POK-07); `null` = unknown. */
  readonly sourceUrl: string | null;
  readonly attributes: SuggestionAttributes;
  /** Source per known attribute; an attribute without an entry is unknown (P-08). Absent = none known. */
  readonly attributeSources?: readonly AttributeSource[];
  /** 1 to 3 reasons from the own data, no percentage and no "match" (FR-ENT-06). */
  readonly reasons: readonly string[];
  /** An exploration card, shown as "something different" (US-ENT-06): outside the keeper's pattern. */
  readonly exploration: boolean;
}

/**
 * Why there is nothing to suggest, and what to do next (P-09). The two `zone_` reasons belong to a deck filtered to one
 * light zone (US-ENT-07): the catalog has no species of the zone, or the account decided all of them.
 */
export interface NoSuggestions {
  readonly reason:
    "catalog_empty" | "all_decided" | "deck_exhausted" | "zone_catalog_empty" | "zone_all_decided";
  readonly text: string;
  readonly nextAction: string;
}

/** The deck is filtered to one light zone (US-ENT-07); says whether the catalog suffices for it. */
export interface ZoneFilter {
  /** Light zone 2 to 4 of the catalog. */
  readonly zone: number;
  /** Name of the account's zone; `null` = the account has no such zone. */
  readonly name: string | null;
  /** Candidates of the zone after the filters (all decks). */
  readonly available: number;
  /** Set when fewer candidates than the buffer remain: what the view says and what to do next (P-09). */
  readonly shortfall: { readonly text: string; readonly nextAction: string } | null;
}

export interface SuggestionDeck {
  /** Deck number, starting at 1. */
  readonly deck: number;
  readonly suggestions: readonly Suggestion[];
  /** `null` while there are suggestions. */
  readonly empty: NoSuggestions | null;
  /** `null` without a zone filter (US-ENT-07). */
  readonly zoneFilter: ZoneFilter | null;
}

export interface SuggestionOptions {
  /** Deck number, starting at 1 (default 1). */
  readonly deck?: number;
  /** Only species of this light zone 2 to 4 (US-ENT-07, "Discover for <zone>"). */
  readonly zone?: number;
}

export interface SuggestionsDependencies {
  readonly ownership: OwnershipDependencies;
  readonly tree: TaxonCardSource;
  readonly wishes: Pick<WishStore, "open" | "bought" | "discarded">;
  /** Stock per light zone 2 to 4 (US-LIC-02) for the space reason; without it no space reason arises (P-08). */
  readonly stock?: Pick<ZoneStockSource, "stock" | "buffer">;
  /** The clock for the local day that fixes the exploration picks (FR-ENT-05); defaults to the system clock. */
  readonly clock?: () => Date;
  /** The stored attribute facts of species with source and license (US-ENT-09); without it every attribute is unknown. */
  readonly attributes?: { forSpecies(names: readonly string[]): Promise<readonly AttributeFact[]> };
}
