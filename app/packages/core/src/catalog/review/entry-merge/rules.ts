// Which two entries can be merged (US-VAR-03, FR-VAR-01). Pure; the database checks the same rules again.
import type { Species } from "../../species";
import { isApprovedSpecies } from "../../types";

export type MergeRefusal =
  | "review.merge_same_entry"
  | "review.entry_not_mergeable"
  | "review.merge_species_differ"
  | "review.merge_other_direction";

/** An approved cultivar entry, the only kind this merge handles (approved species are issue 1583). */
const isEntry = (s: Species | null): s is Species => isApprovedSpecies(s) && s.cultivar !== null;

/**
 * The species links of the two entries. Allowed: both linked to the same species, both without one, or only the merged
 * entry without one (the remaining entry then keeps its species).
 */
function speciesRefusal(from: Species, into: Species): MergeRefusal | null {
  const fromSpecies = from.parentSpecies?.id ?? null;
  if (fromSpecies === null) return null;
  const intoSpecies = into.parentSpecies?.id ?? null;
  if (intoSpecies === null) return "review.merge_other_direction";
  return fromSpecies === intoSpecies ? null : "review.merge_species_differ";
}

/** Why `from` cannot be merged into `into`, or `null` when it can. */
export function mergeRefusal(from: Species | null, into: Species | null): MergeRefusal | null {
  if (from && into && from.id === into.id) return "review.merge_same_entry";
  if (!isEntry(from) || !isEntry(into)) return "review.entry_not_mergeable";
  return speciesRefusal(from, into);
}
