import type { ArchivedEntry } from "@pflanzendex/core";

/**
 * The plant's own name and its species (DM-BES-03, owner answer Q-68): a name that starts with the species and a dash is
 * "<species> – <own name>", so the title is the own name and the species stands once, in the meta line or beside the title.
 * Any other name stays whole, so nothing disappears (P-10).
 */
export function titleOf(e: ArchivedEntry): string {
  const prefix = e.speciesName === null ? null : `${e.speciesName} – `;
  return prefix !== null && e.name.startsWith(prefix) && e.name.length > prefix.length
    ? e.name.slice(prefix.length)
    : e.name;
}

/**
 * True for a plant without an own name: its title already is the species, so a meta line or a page names the species once, as the
 * title, and does not repeat it (Q-68; the plants list does the same).
 */
export function titleIsSpecies(e: ArchivedEntry): boolean {
  return e.speciesName !== null && titleOf(e) === e.speciesName;
}
