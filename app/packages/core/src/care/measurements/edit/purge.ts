import type { Result } from "../../../kernel";
import { enqueueJob, JOB_LIMITS, type JobHandler, type JobQueue } from "../../../jobs";
import type { MeasurementStore } from "../types";

// The background job that drops a deleted measurement for good (US-WAC-08). The undo window of a deletion is over when
// it runs; until then the row and its photo object stay, so `measurement.restore` can take them back.

export const MEASUREMENT_PURGE_JOB = "measurement.deleted_purge";

/** The undo window (assumption): one hour after the deletion the row and its photo object are removed for good. */
export const MEASUREMENT_PURGE_AFTER_MS = 60 * 60 * 1000;

/** The purge retries for about a day if the object store is down (`JOB_LIMITS.backoff`, doubled each time up to the cap). */
const JOB_ATTEMPTS = 12;

/** Port of the photo storage, as `care` needs it (ADR 0003): the object of one photo of one account. */
export interface PhotoRemoval {
  remove(accountId: string, name: string): Promise<Result<void>>;
}

/**
 * Orders the purge of a deleted row. The key holds the deletion time, so a later deletion of the same measurement gets
 * its own job and an earlier job never drops a newer row (the purge checks the time as well).
 */
export function orderMeasurementPurge(
  deps: { readonly queue: JobQueue; readonly now: () => Date },
  userId: string,
  measurementId: string,
  deletedAt: Date,
): ReturnType<typeof enqueueJob> {
  return enqueueJob(deps, {
    type: MEASUREMENT_PURGE_JOB,
    dedupeKey: `${measurementId}:${deletedAt.toISOString()}`,
    payload: { accountId: userId, measurementId, deletedAt: deletedAt.toISOString() },
    runAt: new Date(deletedAt.getTime() + MEASUREMENT_PURGE_AFTER_MS),
    maxAttempts: Math.min(JOB_ATTEMPTS, JOB_LIMITS.maxAttempts.max),
  });
}

export interface PurgeDependencies {
  readonly tombstones: Pick<MeasurementStore, "purgeDeleted">;
  readonly photos: PhotoRemoval;
}

/**
 * Drops the deleted row and its photo object (US-WAC-08). Repeatable: a row restored or deleted again since the order
 * is not touched. A failed photo removal throws before the row goes, so the job retries and nothing is lost (P-10).
 */
export const measurementPurgeJob =
  (deps: PurgeDependencies): JobHandler =>
  async (job) => {
    const accountId = job.payload["accountId"];
    const measurementId = job.payload["measurementId"];
    const deletedAt = job.payload["deletedAt"];
    if (typeof accountId !== "string") throw new Error("job without account id");
    if (typeof measurementId !== "string") throw new Error("job without measurement id");
    if (typeof deletedAt !== "string") throw new Error("job without deletion time");
    await deps.tombstones.purgeDeleted(
      accountId,
      measurementId,
      new Date(deletedAt),
      async (photo) => {
        const removed = await deps.photos.remove(accountId, photo);
        if (!removed.ok) throw new Error(`photo not removed: ${removed.error.code}`);
      },
    );
  };
