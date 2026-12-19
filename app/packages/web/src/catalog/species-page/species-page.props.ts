import type { ReactNode } from "react";
import type { Species } from "@pflanzendex/core";
import type { PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { QuickFilters } from "../search-view/search-filters/search-filters";

export type SpeciesPageProps = {
  api: string;
  token: () => Promise<string | undefined>;
  onChoose: (species: Species) => void;
  /**
   * The species page of a tab (US-QS-32): the page shows the profile of this species, the one the address names (a link
   * from another area, e.g. the Pokédex, US-POK-09). Without it the page is the search of the catalog.
   */
  openId?: string | null;
  /** The tab whose stack holds the species page; "Entdecken" for a link that belongs to no tab. */
  tab?: PageTab;
  /**
   * The proposal form starts with this light zone 2 to 4 (US-ENT-07, F-0240): a deck for one zone that has no card sends the
   * keeper here to propose a species for the zone; the app reads it from the address and wires it.
   */
  proposalZone?: number;
  /** Start the search with this text (a bought wish whose species is not in the catalog yet, US-WUN-05). */
  initialSearch?: string;
  /**
   * A section below the profile of a species that another module provides, e.g. my care profile (US-BES-09, US-QS-14);
   * the app wires it (`catalog` does not know `collection`).
   */
  profileSection?: (species: Species) => ReactNode;
  /** Shown below the title of a destination (Entdecken, mode Katalog): the headings are h2 (US-QS-14). */
  embedded?: boolean;
  /**
   * The chips "Leicht" and "Noch nicht gefangen" under the search field, with the ids of the caught species that the app
   * reads from `pokedex` (`null` while unknown); only "Entdecken" sets it, so the collection's hand-over has no chips
   * (US-QS-15, US-QS-21, issue 2587).
   */
  quickFilters?: QuickFilters;
};
