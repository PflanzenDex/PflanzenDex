// "Gegossen" for several plants at once (US-BES-20): the event of `monitoring.water` for each plant, but a plant that
// cannot be written is refused alone and the others are saved (P-10). The rules of the event itself do not change.
import { splitActiveSpecimenIds } from "../../collection";
import { defineOperation, ok, writeDay } from "../../kernel";
import type { BatchWriteResult } from "../types";
import { batchSwitchedOff, type BatchSwitchDependencies } from "./batch-switch";
import { monitoringWaterSchema, type WateredDependencies } from "./watering";

/**
 * Logs a manual watering for each of up to `MAX_WATERED` plants on today's local date in `timeZone` (NFR-08), or on
 * `date` for a write that waited on a device (US-QS-30), never after today. A foreign or unknown plant
 * (`specimen.not_found`, the same for both, P-04) and an archived one (`specimen.archived`) are listed in `refused`;
 * every other plant gets its own entry. A repeat writes nothing new and reports no plant in `createdSpecimenIds`.
 * With the keeper switch off nothing is written (`onboarding.keeper_off`).
 */
export const monitoringWaterBatch = (deps: WateredDependencies & BatchSwitchDependencies) =>
  defineOperation({
    name: "monitoring.water_batch",
    schema: monitoringWaterSchema,
    run: async ({ userId }, input) => {
      if (await deps.keeperOff(userId)) return batchSwitchedOff();
      const day = writeDay(deps.clock(), input);
      if (!day.ok) return day;
      const date = day.value;
      const { accepted, refused } = await splitActiveSpecimenIds(
        deps.specimens,
        userId,
        input.specimenIds,
      );
      const made = new Set(
        await deps.watering.record(
          userId,
          accepted.map((specimenId) => ({ specimenId, date })),
        ),
      );
      const createdSpecimenIds = accepted.filter((id) => made.has(id));
      return ok<BatchWriteResult>({ date, specimens: accepted, createdSpecimenIds, refused });
    },
  });
