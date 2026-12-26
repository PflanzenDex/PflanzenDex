import { texts } from "@/shared/lib/text-rules/texts";
import table from "../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/**
 * The caption of a family section (US-QS-32, SG-FMT-03, F-0142; owner decision 2026-12-15/17): "3 von 14 Arten gefangen"
 * once the species count of the family is known (US-POK-03), "12 Arten" while it is not: the species of the family the
 * keeper caught, with their noun and no hint about the total. A number is never guessed (P-08).
 */
export function familyCaption(caught: number, total: number | null): string {
  if (total === null) return ui(caught === 1 ? "species.one" : "species.other", { count: caught });
  return ui(total === 1 ? "family.known.one" : "family.known.other", { caught, total });
}
