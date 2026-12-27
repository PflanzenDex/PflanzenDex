import type { ReactNode } from "react";
import type { Species } from "@pflanzendex/core";
import type { Fact } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";

/** What the care part of the species page gets from the catalog (US-BES-09, issue 1985). */
export type CareSlot = {
  /** The catalog's care facts without light zone and dormancy: those depend on the keeper's care profile. */
  readonly catalog: readonly Fact[];
  /** "Pflegeprofil bearbeiten", the one action of the care part; nothing where no profile can be edited. */
  readonly edit: ReactNode;
  /** The line for a species whose care is unknown. */
  readonly nothing: ReactNode;
};

/**
 * What other modules add to the species page (US-POK-09, US-BES-09); the app wires it, because `catalog` does not know
 * `collection`, `pokedex` or `wishlist`.
 */
export type SpeciesParts = {
  /** The keeper's catch on top of the page; nothing while the species is not caught. */
  readonly keeper?: (species: Species) => ReactNode;
  /**
   * Whether `keeper` can take its place (US-QS-14, DS-54): the page keeps its skeleton until then. A hook, so what it
   * reads starts with the read of the species.
   */
  readonly useKeeperSettled?: () => boolean;
  /** The actions for a species that can be chosen; without it one "Pflanze anlegen". */
  readonly add?: (species: Species, onAdd: () => void) => ReactNode;
  /** The care part with the values that apply to the keeper; without it the values of the catalog. */
  readonly care?: (species: Species, slot: CareSlot) => ReactNode;
  /** A link to an outside source (F-0045); without it the source stands as text. */
  readonly sourceLink?: (href: string, text: string) => ReactNode;
  /**
   * The credit of a Wikipedia story, with the license and the link to the article (FR-POK-07); without it the source stands
   * as the other sources do.
   */
  readonly wikipediaCredit?: (href: string | null, label: string) => ReactNode;
};
