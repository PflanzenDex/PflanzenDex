import type { SpeciesSource } from "../../collection";

/**
 * A plant is variegated when its catalog entry is a cultivar: only variegated cultivars get an entry of their own
 * (US-VAR-01). An entry the account cannot read counts as not variegated, so nothing is offered for it.
 */
export async function isVariegated(
  species: Pick<SpeciesSource, "find">,
  userId: string,
  speciesId: string,
): Promise<boolean> {
  const entry = await species.find(userId, speciesId);
  return Boolean(entry?.cultivar);
}
