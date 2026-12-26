import { planMarkers, speciesDisplayName, type SpecimenRow } from "../../../../collection";
import type { HandoverSpecimen } from "./ports";

/** The naming rule and the markers for the received specimen (DM-BES-03, US-BES-03); a refusal names the fix. */
export function plan(
  species: { germanName: string | null; latinName: string },
  marker: string | null,
  siblings: readonly HandoverSpecimen[],
  speciesId: string,
) {
  const name = speciesDisplayName(species);
  const same = siblings.filter((z) => z.speciesId === speciesId) as readonly SpecimenRow[];
  return { name, plan: planMarkers({ speciesName: name, marker, answers: [], siblings: same }) };
}
