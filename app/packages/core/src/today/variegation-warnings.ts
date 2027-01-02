// The variegation warnings in the today list (US-VAR-08): the events of the account in one read, one item per plant with
// what they warn about, the next steps and the sources. Read only (P-01). No reminder or push derives from it.
import {
  variegationWarning,
  warningApplies,
  type VariegationEventRow,
  type VariegationStore,
  type VariegationWarning,
} from "../care";
import { isActive, type SpecimenRow, type SpeciesSource } from "../collection";
import type { TodayItem } from "./today-types";

export interface VariegationWarningDependencies {
  readonly variegationEvents: Pick<VariegationStore, "listAll">;
  /** Whether the keeper switched the variegation function off (US-ONB-09). */
  readonly variegationOff: (userId: string) => Promise<boolean>;
  readonly species: Pick<SpeciesSource, "findMany">;
}

const warningItem = (plant: SpecimenRow, { risks }: VariegationWarning): TodayItem => ({
  id: `variegation:${plant.id}`,
  kind: "variegation_warning",
  specimenId: plant.id,
  specimenName: plant.name,
  text: `„${plant.name}“: ${risks.map((r) => `${r.finding} ${r.risk}`).join(" ")}`,
  nextAction: risks.map((r) => r.step).join(" "),
  target: "variegation",
  sources: risks.flatMap((r) => r.sources),
});

function byPlant(
  events: readonly VariegationEventRow[],
): ReadonlyMap<string, VariegationEventRow[]> {
  const grouped = new Map<string, VariegationEventRow[]>();
  for (const event of events) {
    const own = grouped.get(event.specimenId);
    if (own) own.push(event);
    else grouped.set(event.specimenId, [event]);
  }
  return grouped;
}

/** One item for each plant of the keeper whose events warn; `specimens` are all of the account. */
export async function variegationItems(
  deps: VariegationWarningDependencies,
  userId: string,
  specimens: readonly SpecimenRow[],
): Promise<TodayItem[]> {
  const [keeperOff, events] = await Promise.all([
    deps.variegationOff(userId),
    deps.variegationEvents.listAll(userId),
  ]);
  const grouped = byPlant(events);
  const warned = specimens.flatMap((plant) => {
    const warning = variegationWarning(grouped.get(plant.id) ?? []);
    return warning ? [{ plant, warning }] : [];
  });
  if (keeperOff || warned.length === 0) return [];
  // The species of the warned plants in one read: only a cultivar still is variegated (NFR-12).
  const species = await deps.species.findMany(
    userId,
    warned.map((w) => w.plant.speciesId),
  );
  return warned.flatMap(({ plant, warning }, i) => {
    const variegated = Boolean(species[i]?.cultivar);
    const applies = warningApplies({ keeperOff, variegated, archived: !isActive(plant) });
    return applies ? [warningItem(plant, warning)] : [];
  });
}
