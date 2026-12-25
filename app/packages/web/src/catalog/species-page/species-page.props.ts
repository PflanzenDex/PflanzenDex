import type { ReactNode } from "react";
import type { Species } from "@pflanzendex/core";
import type { PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { SpeciesParts } from "../profile-view/species-parts";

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
   * The content of the page of my care profile of the species (US-BES-09, US-QS-32), pushed from the care part; the app
   * wires it from another module (`catalog` does not know `collection`). `onCancel` is the way out of its form, the same as
   * Back.
   */
  profileSection?: (speciesId: string, onCancel: () => void) => ReactNode;
  /** What other modules add to the page: the keeper's catch, the actions, the care values and the source links. */
  parts?: SpeciesParts | undefined;
  /**
   * The picture of the species with its source and license at the top of the profile (US-POK-03, SG-PHOTO-03), from
   * another module; the app wires it (`catalog` does not know `pokedex`).
   */
  profilePicture?: (species: Species) => ReactNode;
  /** Shown below the title of a destination (Entdecken, mode Katalog): the headings are h2 (US-QS-14). */
  embedded?: boolean;
  /**
   * The chips "Leicht" and "Noch nicht gefangen" under the search field (the filter "Noch nicht gefangen" is applied by
   * the server, FR-BES-24); only "Entdecken" sets it, so the collection's hand-over has no chips (US-QS-15, US-QS-21,
   * issue 2587).
   */
  quickFilters?: boolean;
};
