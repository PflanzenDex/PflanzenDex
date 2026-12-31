// The background job that removes a photo object no event points at any more: the event was removed, or its photo was
// replaced or taken off (US-VAR-07). A failed removal retries, so nothing is forgotten silently (P-10).
import { enqueueJob, JOB_LIMITS, type JobHandler, type JobQueue } from "../../../jobs";
import { appError, failed, ok, type Result } from "../../../kernel";
import type { PhotoRemoval } from "../../measurements/edit/purge";
import { PHOTO_NAME_PATTERN } from "../../measurements/types";

export const VARIEGATION_PHOTO_PURGE_JOB = "variegation.photo_purge";

/** The purge retries for about a day if the object store is down (`JOB_LIMITS.backoff`). */
const JOB_ATTEMPTS = 12;

/**
 * Orders the removal of one object of one account; without an object there is nothing to order. Its name is unique, so it
 * is the dedupe key. A refused order is `system.unexpected`, as for the measurement purge (P-10). The callers order only
 * after their change: the job does not ask whether an event still points at the object.
 */
export async function orderVariegationPhotoPurge(
  deps: { readonly queue: JobQueue; readonly clock: () => Date },
  userId: string,
  photo: string | null,
): Promise<Result<void>> {
  if (photo === null) return ok(undefined);
  const ordered = await enqueueJob(
    { queue: deps.queue, now: deps.clock },
    {
      type: VARIEGATION_PHOTO_PURGE_JOB,
      dedupeKey: photo,
      payload: { accountId: userId, photo },
      runAt: deps.clock(),
      maxAttempts: Math.min(JOB_ATTEMPTS, JOB_LIMITS.maxAttempts.max),
    },
  );
  return ordered.ok
    ? ok(undefined)
    : failed(appError("system.unexpected", { cause: ordered.error }));
}

export const variegationPhotoPurgeJob =
  (deps: { readonly photos: PhotoRemoval }): JobHandler =>
  async (job) => {
    const accountId = job.payload["accountId"];
    const photo = job.payload["photo"];
    if (typeof accountId !== "string") throw new Error("job without account id");
    if (typeof photo !== "string" || !PHOTO_NAME_PATTERN.test(photo))
      throw new Error("job without photo name");
    const removed = await deps.photos.remove(accountId, photo);
    if (!removed.ok) throw new Error(`photo not removed: ${removed.error.code}`);
  };
