// The species link of a cultivar entry (FR-VAR-01, US-VAR-01): a variegated form belongs to exactly one approved species,
// the one with the same genus and epithet, under its name or a synonym. A cultivar without epithet (a hybrid) has no
// species of its own: it takes the entry of its genus alone, if there is one. Pure: no I/O.
import { isApprovedSpecies } from "../../types";
import type { SpeciesHit, SpeciesValues } from "../types";
import { normalize } from "./name";

/**
 * The name key of the species a cultivar entry belongs to: genus and epithet (the genus alone for a cultivar without
 * epithet). `null` for a species.
 */
export function parentKey(
  values: Pick<SpeciesValues, "genus" | "epithet" | "cultivar">,
): string | null {
  if (values.cultivar === null) return null;
  return normalize([values.genus, values.epithet].filter(Boolean).join(" "));
}

/**
 * The species among the hits of that key (`SpeciesStore.exact`): approved and no cultivar, and for a cultivar without
 * `epithet` an entry of the genus alone. A species of that Latin name comes before one that carries it as a synonym; a
 * match on a common name is no species link.
 */
export function parentAmong(
  hits: readonly SpeciesHit[],
  epithet: string | null,
): SpeciesHit | null {
  const species = hits.filter(
    (h) => isApprovedSpecies(h) && h.cultivar === null && (epithet !== null || h.epithet === null),
  );
  return (
    species.find((h) => h.hit?.field === "latin") ??
    species.find((h) => h.hit?.field === "synonym") ??
    null
  );
}
