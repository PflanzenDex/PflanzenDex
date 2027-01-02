import {
  MEASUREMENT_PURGE_JOB,
  measurementCorrect,
  measurementCorrectCheck,
  measurementDelete,
  measurementPurgeJob,
  measurementRecord,
  measurementRecordCheck,
  measurementRestore,
  removeImage,
  STAGED_PHOTO_PURGE_JOB,
  stagedPhotoPurgeJob,
  type ObjectStore,
} from "@pflanzendex/core";
import { JobsPostgres, MeasurementsPostgres, SpecimenPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

/**
 * The measurement operation (US-WAC-01), built once: the app's route and the AI client's write tool run this same
 * operation with the same clock (KI-R10, FR-KI-14), so the checks, the error codes and the date rules are shared. `check`
 * is what it would refuse, asked before a draft of the AI client is stored (US-KI-14).
 */
export function measurementRecordFor(pool: Pool, clock: () => Date) {
  const deps = {
    measurements: new MeasurementsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
    clock,
  };
  return { ...measurementRecord(deps), check: measurementRecordCheck(deps) };
}

/**
 * The edit operations of a measurement (US-WAC-08): correction, deletion and the restore of a deletion. Built once per
 * app, with the same clock as the record operation, so the date rules are the same everywhere. The deletion orders the
 * purge job of the deleted row (`measurementPurgeHandlers`). The AI client's write tool runs the same correction; its `check`
 * is what it would refuse, asked before a draft is stored (US-KI-14).
 */
export function measurementEditFor(pool: Pool, clock: () => Date) {
  const measurements = new MeasurementsPostgres(pool);
  const specimens = new SpecimenPostgres(pool);
  const edit = { measurements, specimens, clock };
  return {
    correct: { ...measurementCorrect(edit), check: measurementCorrectCheck(edit) },
    remove: measurementDelete({ measurements, specimens, queue: new JobsPostgres(pool), clock }),
    restore: measurementRestore({ measurements, specimens, clock }),
  };
}

/**
 * The job handler that drops a deleted measurement for good after its undo window (US-WAC-08): the row and its photo
 * object, and the photo of an AI draft that nobody adopted in time (US-KI-14). Without a photo store (`NO_STORE`) a photo removal fails, so the job retries and ends dead, visibly (P-10).
 */
export function measurementPurgeHandlers(pool: Pool, store: ObjectStore) {
  const photos = {
    remove: (accountId: string, name: string) => removeImage(store, accountId, name),
  };
  return {
    [MEASUREMENT_PURGE_JOB]: measurementPurgeJob({
      tombstones: new MeasurementsPostgres(pool),
      photos,
    }),
    [STAGED_PHOTO_PURGE_JOB]: stagedPhotoPurgeJob({ photos }),
  };
}
