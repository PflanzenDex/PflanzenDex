import {
  measurementCorrect,
  measurementDelete,
  measurementRecord,
  measurementRestore,
} from "@pflanzendex/core";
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

/**
 * The edit operations of a measurement (US-WAC-08): correction, deletion and the restore of a deletion. Built once per
 * app, with the same clock as the record operation, so the date rules are the same everywhere.
 */
export function measurementEditFor(pool: Pool, clock: () => Date) {
  const measurements = new MeasurementsPostgres(pool);
  const specimens = new SpecimenPostgres(pool);
  return {
    correct: measurementCorrect({ measurements, specimens, clock }),
    remove: measurementDelete({ measurements, specimens }),
    restore: measurementRestore({ measurements, specimens, clock }),
  };
}
