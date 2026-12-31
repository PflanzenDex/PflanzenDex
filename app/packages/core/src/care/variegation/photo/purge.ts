// The background job that removes a photo object no event points at any more: the event was removed, or its photo was
// replaced or taken off (US-VAR-07). A failed removal retries, so nothing is forgotten silently (P-10).
import { enqueueJob, JOB_LIMITS, type JobHandler, type JobQueue } from "../../../jobs";
import type { PhotoRemoval } from "../../measurements/edit/purge";
import { PHOTO_NAME_PATTERN } from "../../measurements/types";

export const VARIEGATION_PHOTO_PURGE_JOB = "variegation.photo_purge";

/** The purge retries for about a day if the object store is down (`JOB_LIMITS.backoff`). */
const JOB_ATTEMPTS = 12;

/** Orders the removal of one object of one account. Its name is unique, so it is the dedupe key. */
export function orderVariegationPhotoPurge(
  deps: { readonly queue: JobQueue; readonly clock: () => Date },
  userId: string,
  photo: string,
): ReturnType<typeof enqueueJob> {
  return enqueueJob(
    { queue: deps.queue, now: deps.clock },
    {
      type: VARIEGATION_PHOTO_PURGE_JOB,
      dedupeKey: photo,
      payload: { accountId: userId, photo },
      runAt: deps.clock(),
      maxAttempts: Math.min(JOB_ATTEMPTS, JOB_LIMITS.maxAttempts.max),
    },
  );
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
