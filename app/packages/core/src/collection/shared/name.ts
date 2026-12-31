import type { Species } from "../../catalog";

/** The species of a specimen as a card or an archive row carries it: as it is called, and both names apart (SG-TYPE-08). */
export interface SpeciesNames {
  /** Name of the species, `null` means "unknown" (P-08): the species is (no longer) visible for this account. */
  readonly speciesName: string | null;
  /** The scientific and the German name; `null` or absent (a card the web kept from before them) = unknown (P-08). */
  readonly speciesLatinName?: string | null;
  readonly speciesGermanName?: string | null;
  /** The names of the cultivar entries merged into the entry of this plant (US-VAR-03); absent without a merge. */
  readonly formerNames?: readonly string[];
}

/** The name of the species as the keeper calls it: German, else Latin (assumption; never an invented name, P-08). */
export function speciesDisplayName(species: Pick<Species, "germanName" | "latinName">): string {
  return species.germanName ?? species.latinName;
}

/**
 * The name a species is shown and sorted by (US-QS-32, F-0119): the German name where the species has one that is not the
 * scientific name itself, else the scientific name. An empty German name is none (P-08).
 */
export function shownSpeciesName(scientific: string, german: string | null): string {
  return german && german !== scientific ? german : scientific;
}

/** Naming rule DM-BES-03: `Species`, with a marker `Species – marker` (en dash with spaces). */
export function specimenName(speciesName: string, marker: string | null): string {
  return marker ? `${speciesName} – ${marker}` : speciesName;
}

/**
 * The species of a specimen as a view needs it: as it is called and both names apart, so the view can set the scientific one
 * in italics (SG-TYPE-08). A species the account cannot see has none (P-08). A cultivar entry that took in another one also
 * gives the former names, so the plant page can say what the plant was listed as (US-VAR-03).
 */
export function speciesFields(
  species: Pick<Species, "germanName" | "latinName" | "formerNames"> | null | undefined,
): Required<Omit<SpeciesNames, "formerNames">> & Pick<SpeciesNames, "formerNames"> {
  if (!species) return { speciesName: null, speciesLatinName: null, speciesGermanName: null };
  return {
    speciesName: speciesDisplayName(species),
    speciesLatinName: species.latinName,
    speciesGermanName: species.germanName,
    ...(species.formerNames?.length ? { formerNames: species.formerNames } : {}),
  };
}
