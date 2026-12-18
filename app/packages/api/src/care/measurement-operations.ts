import { measurementRecord } from "@pflanzendex/core";
import { MeasurementsPostgres, SpecimenPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

/**
 * The measurement operation (US-WAC-01), built once: the app's route and the AI client's write tool run this same
 * operation with the same clock (KI-R10, FR-KI-14), so the checks, the error codes and the date rules are shared.
 */
export function measurementRecordFor(pool: Pool, clock: () => Date) {
  return measurementRecord({
    measurements: new MeasurementsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
    clock,
  });
}
