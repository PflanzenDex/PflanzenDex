import { texts } from "@/shared/lib/text-rules/texts";
import table from "../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/**
 * The caption of a family section (US-QS-32, SG-STATE-06, SG-FMT-03, F-0142): "2 von 14 Arten gefangen" once the species
 * count of the family is known, "1 Art gefangen · Artenzahl unbekannt" while it is not (US-POK-03). A number is never
 * guessed (P-08), and no figure stands without its noun.
 */
export function familyCaption(caught: number, total: number | null): string {
  if (total === null)
    return ui(caught === 1 ? "family.unknown.one" : "family.unknown.other", { caught });
  return ui(total === 1 ? "family.known.one" : "family.known.other", { caught, total });
}
