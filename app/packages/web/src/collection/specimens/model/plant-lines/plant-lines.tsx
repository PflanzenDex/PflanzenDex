// What a row names a plant by (US-QS-32, owner answer Q-68, SG-TYPE-08): one rule for the rows of the Sammlung and the check
// rows of the pickers (US-BES-17, US-BES-20).
import type { ReactNode } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { plantNameText } from "@/shared/species-name/species-name";
import { speciesLines } from "@/shared/species-name/species-name.lines";

/**
 * The species of a plant by its leading name (SG-TYPE-08): the German one upright, else the scientific one in italics. For a
 * card that carries neither, the name without the marker it ends in (DM-BES-03); a name that does not end in its marker stays
 * whole, so nothing disappears (P-10).
 */
function speciesOf(card: SpecimenCard): ReactNode {
  if (card.speciesLatinName)
    return speciesLines(card.speciesLatinName, card.speciesGermanName ?? null).title;
  if (card.speciesName !== null) return card.speciesName;
  const suffix = card.marker ? ` – ${card.marker}` : null;
  return suffix !== null && card.name.endsWith(suffix)
    ? card.name.slice(0, -suffix.length)
    : card.name;
}

/**
 * A plant with its own name (its marker) shows that name as the title and its species on the meta line; a plant without one
 * shows its name as the title, which is the species name derived by DM-BES-03, and no species again (`null`). A scientific
 * name is italic wherever it stands (SG-TYPE-06).
 */
export function plantLines(card: SpecimenCard): { title: ReactNode; species: ReactNode } {
  if (card.marker) return { title: card.marker, species: speciesOf(card) };
  return { title: plantNameText(card.name, card.speciesLatinName), species: null };
}
