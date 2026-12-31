// The variegation history of one plant (US-VAR-07): read on every request, newest event first. The warnings of US-VAR-08
// are computed from the same events and travel with them.
import { SPECIMEN_STATUS_ARCHIVED, type SpecimenStore, type SpeciesSource } from "../../collection";
import { isId } from "../../kernel";
import type { VariegationStore, VariegationView } from "./types";
import { isVariegated } from "./variegated";
import { variegationWarning, warningApplies } from "./warning";

export interface VariegationViewDependencies {
  readonly events: Pick<VariegationStore, "list">;
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly species: Pick<SpeciesSource, "find">;
  /** Whether the keeper switched the variegation function off (US-ONB-09). */
  readonly keeperOff: (userId: string) => Promise<boolean>;
}

/**
 * The events of one plant of the keeper (US-VAR-07). A foreign or unknown plant gives `null`, so the answer looks the
 * same for both (P-04). With the keeper switch off the view still holds the logged events, flagged `keeperOff`: they are
 * recorded facts and stay readable; only writes are refused (P-12, P-10). The warning is absent then, as it is for an
 * archived plant and for one that is no cultivar (US-VAR-08).
 */
export async function variegationView(
  deps: VariegationViewDependencies,
  userId: string,
  specimenId: string,
): Promise<VariegationView | null> {
  if (!isId(specimenId)) return null;
  const specimen = await deps.specimens.find(userId, specimenId.toLowerCase());
  if (!specimen) return null;
  const [variegated, keeperOff, events] = await Promise.all([
    isVariegated(deps.species, userId, specimen.speciesId),
    deps.keeperOff(userId),
    deps.events.list(userId, specimen.id),
  ]);
  const archived = specimen.status === SPECIMEN_STATUS_ARCHIVED;
  const warning = warningApplies({ keeperOff, variegated, archived })
    ? variegationWarning(events)
    : null;
  return { specimenId: specimen.id, variegated, keeperOff, events, warning };
}
