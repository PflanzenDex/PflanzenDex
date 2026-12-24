import type { FieldSource, SpeciesSourcesStore, SpeciesStore } from "../types";
import { speciesLoad } from "./search";

/**
 * `speciesLoad` with the source of each field that has one (FR-BES-25, US-POK-09): the species page prints a source line
 * per source and credits the story. Only a species the account may read is asked for its sources (P-04).
 */
export async function speciesLoadWithSources(
  store: SpeciesStore,
  sources: SpeciesSourcesStore,
  userId: string,
  id: string,
) {
  const species = await speciesLoad(store, userId, id);
  if (!species) return null;
  const fieldSources: readonly FieldSource[] = await sources.fieldSources(userId, species.id);
  return { ...species, fieldSources };
}
