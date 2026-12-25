import type { ReactNode } from "react";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import type { DeckState } from "./deck-state";

/**
 * The notice of the last answer as it is shown: it names the card that was just answered, and a scientific name in it stands
 * in italics (SG-TYPE-06, issue 2175). `null` while there is none.
 */
export const noticeText = (s: DeckState): ReactNode => {
  const c = s.round[s.pos - 1];
  return s.notice === null
    ? null
    : nameInText(s.notice, namedSpecies(c?.speciesLatin, c?.speciesGerman));
};
