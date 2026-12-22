// The read of one plant's latest watering (US-MON-05, US-QS-32, issue 3124), for the page of the plant.
import { appError, failed, isId, ok, type Result } from "../../kernel";
import type { SpecimenStore } from "../../collection";
import type { WateringStore } from "../types";

/** What the page of a plant shows of its watering (US-MON-05): the latest date over all sources, `null` = never logged. */
export interface WateringView {
  readonly lastWateredOn: string | null;
}

export interface WateringReadDependencies {
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly watering: Pick<WateringStore, "lastWatered">;
}

/**
 * What the page of a plant says about its watering (US-MON-05): the date of its latest entry over all sources, `null`
 * when none is logged (P-08). A foreign or unknown id, and anything that is not an id, is `specimen.not_found`, exactly
 * like a missing plant (P-04, P-05). An archived plant is still read.
 */
export async function wateringOf(
  deps: WateringReadDependencies,
  userId: string,
  specimenId: string,
): Promise<Result<WateringView>> {
  const missing = appError("specimen.not_found", { data: { specimenId } });
  if (!isId(specimenId)) return failed(missing);
  const specimen = await deps.specimens.find(userId, specimenId);
  if (!specimen) return failed(missing);
  const last = await deps.watering.lastWatered(userId, [specimen.id]);
  return ok({ lastWateredOn: last.get(specimen.id) ?? null });
}
