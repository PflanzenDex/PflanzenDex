// "Gedüngt" for several plants at once (US-BES-20): the event of `monitoring.fertilize` for each plant, but a plant that
// cannot be written is refused alone and the others are saved (P-10).
import { splitActiveSpecimenIds, type SpecimenStore } from "../../collection";
import {
  calendarDateField,
  defineOperation,
  idListField,
  ok,
  orNull,
  recentWriteDay,
  shape,
  timeZoneField,
} from "../../kernel";
import type { BatchWriteResult } from "../types";
import type { FertilizingStore } from "./types";
import { batchSwitchedOff, type BatchSwitchDependencies } from "../watering/batch-switch";
import { MAX_WATERED } from "../watering/watering";

export interface FertilizedBatchDependencies extends BatchSwitchDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly fertilizing: Pick<FertilizingStore, "record">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

const schema = shape({
  specimenIds: idListField("specimenIds", MAX_WATERED),
  timeZone: timeZoneField("timeZone"),
  date: orNull(calendarDateField("date")),
});

/**
 * Logs fertilizing for each of up to `MAX_WATERED` plants (the same limit as the watering) on today's local date in
 * `timeZone` (NFR-08), or on `date` for a write that waited on a device, never after today and at most 90 days back
 * (US-MON-09, US-QS-30). A foreign or unknown plant (`specimen.not_found`, the same for both, P-04) and an archived one
 * (`specimen.archived`) are listed in `refused`; every other plant gets its own entry. A repeat writes nothing new.
 * With the keeper switch off nothing is written (`onboarding.keeper_off`).
 */
export const monitoringFertilizeBatch = (deps: FertilizedBatchDependencies) =>
  defineOperation({
    name: "monitoring.fertilize_batch",
    schema,
    run: async ({ userId }, input) => {
      if (await deps.keeperOff(userId)) return batchSwitchedOff();
      const day = recentWriteDay(deps.clock(), input);
      if (!day.ok) return day;
      const date = day.value;
      const { accepted, refused } = await splitActiveSpecimenIds(
        deps.specimens,
        userId,
        input.specimenIds,
      );
      const recorded = await deps.fertilizing.record(
        userId,
        accepted.map((specimenId) => ({ specimenId, date })),
      );
      const made = new Set(recorded.createdSpecimenIds);
      const createdSpecimenIds = accepted.filter((id) => made.has(id));
      return ok<BatchWriteResult>({ date, specimens: accepted, createdSpecimenIds, refused });
    },
  });
