import {
  idField,
  integerField,
  ok,
  shape,
  timeZoneField,
  type ErrorDetail,
  type Result,
} from "../../../kernel";
import { enqueueJob, JOB_LIMITS, type JobHandler, type JobQueue } from "../../../jobs";
import { dateField } from "../../shared/fields";
import type { PhotoRemoval } from "../edit/purge";
import { digestField, type PhotoStorage } from "./photo";

// A photo that waits for the keeper (US-KI-14, KI-R3): the AI client sent it with the right "create drafts" only. It went
// through the pipeline of the upload when it arrived (no EXIF, no GPS, QG-D3) and is stored under a name of its own; the
// draft holds that name, never the bytes. Adopting copies it to the measurement, so removing the waiting copy is always safe.

const STAGED_NAME = /^draft-[0-9a-f-]{36}\.webp$/;

/** The object name of a waiting photo; `id` is a fresh UUID. A name of this form never belongs to a measurement. */
export const stagedPhotoName = (id: string) => `draft-${id}.webp`;

const stagedNameField = (field: string) => (value: unknown) =>
  typeof value === "string" && STAGED_NAME.test(value)
    ? value
    : ({ field, code: "input.invalid" } satisfies ErrorDetail);

/** No stored image is larger: the pipeline shrinks to 1600 px (US-WAC-06). */
const EDGE = { min: 1, max: 10_000 };

/** What the draft of a photo holds: the measurement by plant and day, and the waiting photo. */
export const stagedPhotoSchema = shape({
  specimenId: idField("specimenId"),
  timeZone: timeZoneField("timeZone"),
  date: dateField("date"),
  digest: digestField("digest"),
  photo: stagedNameField("photo"),
  width: integerField("width", EDGE),
  height: integerField("height", EDGE),
});

export interface StagedPhoto {
  readonly photo: string;
  readonly width: number;
  readonly height: number;
}

/** The storage `measurement.photo` writes to when the keeper adopts a waiting photo: its copy, not encoded a second time. */
export const stagedPhotoStorage = (
  images: Pick<PhotoStorage, "remove"> & {
    copy(accountId: string, from: string, to: string): Promise<Result<void>>;
  },
  staged: StagedPhoto,
): PhotoStorage => ({
  put: async (accountId, name) => {
    const copied = await images.copy(accountId, staged.photo, name);
    return copied.ok ? ok({ width: staged.width, height: staged.height }) : copied;
  },
  remove: (accountId, name) => images.remove(accountId, name),
});

export const STAGED_PHOTO_PURGE_JOB = "measurement.staged_photo_purge";

/** The purge retries for about a day if the object store is down (`JOB_LIMITS.backoff`). */
const JOB_ATTEMPTS = 12;

/** Orders the removal of a waiting photo at `runAt`, when its draft has expired; ordered before the photo is stored. */
export const orderStagedPhotoPurge = (
  deps: { readonly queue: JobQueue; readonly now: () => Date },
  target: { readonly accountId: string; readonly photo: string; readonly runAt: Date },
): ReturnType<typeof enqueueJob> =>
  enqueueJob(deps, {
    type: STAGED_PHOTO_PURGE_JOB,
    dedupeKey: target.photo,
    payload: { accountId: target.accountId, photo: target.photo },
    runAt: target.runAt,
    maxAttempts: Math.min(JOB_ATTEMPTS, JOB_LIMITS.maxAttempts.max),
  });

/** Removes a waiting photo; one that is gone already (adopted, discarded) succeeds. A failed removal throws, so it retries. */
export const stagedPhotoPurgeJob =
  (deps: { readonly photos: PhotoRemoval }): JobHandler =>
  async (job) => {
    const { accountId, photo } = job.payload;
    if (typeof accountId !== "string") throw new Error("job without account id");
    if (typeof photo !== "string" || !STAGED_NAME.test(photo))
      throw new Error("job without the name of a waiting photo");
    const removed = await deps.photos.remove(accountId, photo);
    if (!removed.ok) throw new Error(`photo not removed: ${removed.error.code}`);
  };
