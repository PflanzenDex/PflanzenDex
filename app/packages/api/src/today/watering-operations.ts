import {
  monitoringUnwater,
  monitoringWater,
  monitoringWaterBatch,
  type WateredDependencies,
} from "@pflanzendex/core";
import { SpecimenPostgres, WateringPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";
import { batchKeeperOff } from "../monitoring";

/**
 * The watering operations (US-MON-05, US-QS-32), built once: the app's routes and the AI client's write tool run these
 * same operations with the same clock (KI-R10, FR-KI-14), so the checks, the error codes and the one entry per day are
 * shared.
 */
export function wateringOperations(pool: Pool, clock: () => Date) {
  const deps: WateredDependencies = {
    specimens: new SpecimenPostgres(pool),
    watering: new WateringPostgres(pool),
    clock,
  };
  return {
    water: monitoringWater(deps),
    unwater: monitoringUnwater(deps),
    // Several plants, each one saved on its own (US-BES-20); the app only, not released to the AI client.
    waterBatch: monitoringWaterBatch({ ...deps, keeperOff: batchKeeperOff(pool) }),
  };
}
