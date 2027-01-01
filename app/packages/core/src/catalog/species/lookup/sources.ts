import { isId } from "../../../kernel";
import type { FieldSource, SpeciesSourcesStore, SpeciesStore } from "../types";
import { speciesLoad } from "./search";

/**
 * The species of the id, or of the entry that the merged cultivar entry `id` went into (US-VAR-03). Then `mergedFrom`
 * names the asked id, so the page can move to the address of the remaining entry. Never a silent "not found" for the
 * address of a merged entry (P-10).
 */
async function loadFollowingMerge(store: SpeciesStore, userId: string, id: string) {
  const direct = await speciesLoad(store, userId, id);
  if (direct || !isId(id)) return direct;
  const into = (await store.mergedEntry?.(userId, id.toLowerCase())) ?? null;
  const target = into === null ? null : await speciesLoad(store, userId, into);
  return target && { ...target, mergedFrom: id.toLowerCase() };
}

/**
 * `speciesLoad` with the source of each field that has one (FR-BES-25, US-POK-09): the species page prints a source line
 * per source and credits the story. Only a species the account may read is asked for its sources (P-04). The address of a
 * merged cultivar entry answers with the remaining one (US-VAR-03).
 */
export async function speciesLoadWithSources(
  store: SpeciesStore,
  sources: SpeciesSourcesStore,
  userId: string,
  id: string,
) {
  const species = await loadFollowingMerge(store, userId, id);
  if (!species) return null;
  const fieldSources: readonly FieldSource[] = await sources.fieldSources(userId, species.id);
  return { ...species, fieldSources };
}
