import { randomUUID } from "node:crypto";
import {
  appError,
  DRAFT_EXPIRY_DAYS,
  execute,
  failed,
  imageStorage,
  MS_PER_DAY,
  ok,
  orderStagedPhotoPurge,
  photoTarget,
  stagedPhotoName,
  stagedPhotoSchema,
  stagedPhotoStorage,
  type CareWriteSource,
  type DraftForm,
  type PhaseLocationSource,
  type PhotoStorage,
  type WriteRunner,
} from "@pflanzendex/core";
import {
  IdempotencyPostgres,
  JobsPostgres,
  MeasurementsPostgres,
  SpecimenPostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { checkSentPhoto, sentUpload } from "./ai";
import {
  measurementEditFor,
  measurementPhotoFor,
  phaseOperations,
  photoInput,
  photoStorage,
  treatmentOperations,
  type MediaPorts,
} from "./care";
import { writeRunnerOf } from "./collection";

interface CareWriteOptions {
  readonly clock: () => Date;
  readonly phaseLocation?: PhaseLocationSource | undefined;
  /** Without a photo store the photo tool answers `media.storage_unavailable`, like the upload route. */
  readonly media?: MediaPorts | undefined;
}

const unavailable = () => failed(appError("media.storage_unavailable"));

/** The draft expires after 14 days; its photo goes a day later, when nobody can adopt it any more. */
const PURGE_AFTER_MS = (DRAFT_EXPIRY_DAYS + 1) * MS_PER_DAY;

/** `measurement.photo` as the upload route runs it: same input, key space, storage pipeline and clock (FR-KI-14). */
function photoRunner(pool: Pool, clock: () => Date) {
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  return (
    storage: PhotoStorage,
    upload: { bytes: Uint8Array; contentType: string },
    call: { userId: string; input: object; key: string },
  ) =>
    execute(measurementPhotoFor(pool, { storage, clock }, upload), deps, {
      context: { userId: call.userId },
      input: call.input,
      idempotencyKey: call.key,
    });
}

/** A photo as a draft (US-KI-14): processed and stored when it arrives, attached when the keeper adopts it. */
function photoDraft(pool: Pool, media: MediaPorts, clock: () => Date): DraftForm {
  const target = {
    measurements: new MeasurementsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
    clock,
  };
  const purge = { queue: new JobsPostgres(pool), now: clock };
  const images = imageStorage(media);
  const run = photoRunner(pool, clock);
  return {
    schema: stagedPhotoSchema,
    prepare: async (userId, input) => {
      const sent = checkSentPhoto(input);
      if (!sent.ok) return sent;
      const { specimenId, timeZone, date } = sent.value;
      const place = { specimenId, timeZone, date };
      const free = await photoTarget(target, userId, { ...place, replace: false });
      if (!free.ok) return free;
      const photo = stagedPhotoName(randomUUID());
      const runAt = new Date(clock().getTime() + PURGE_AFTER_MS);
      const ordered = await orderStagedPhotoPurge(purge, { accountId: userId, photo, runAt });
      if (!ordered.ok) return failed(appError("system.unexpected", { cause: ordered.error }));
      const upload = sentUpload(sent.value);
      const stored = await images.put(userId, photo, upload);
      if (!stored.ok) return stored;
      const { digest } = photoInput(place, upload.bytes);
      const content = { ...place, digest, photo, ...stored.value };
      return ok({ content, key: { specimenId, date, digest } });
    },
    adopt: async (userId, content, key) => {
      const staged = stagedPhotoSchema(content);
      if (!staged.ok) return staged;
      const { specimenId, timeZone, date, digest } = staged.value;
      const input = { specimenId, timeZone, date, digest };
      const nothing = { bytes: new Uint8Array(), contentType: "" };
      return run(stagedPhotoStorage(images, staged.value), nothing, { userId, input, key });
    },
    release: async (userId, content) => {
      const staged = stagedPhotoSchema(content);
      // A failed removal is no failure of the decision: the ordered purge removes the photo later.
      if (staged.ok) await images.remove(userId, staged.value.photo);
    },
  };
}

/** Attaching a photo to a measurement (US-WAC-06) from an image the client sends as base64 text. */
function photoWrite(pool: Pool, { media, clock }: CareWriteOptions): WriteRunner {
  const run = photoRunner(pool, clock);
  return {
    name: "measurement.photo",
    schema: media ? checkSentPhoto : unavailable,
    run: async (userId, input, key) => {
      const sent = checkSentPhoto(input);
      if (!sent.ok) return sent;
      if (!media) return unavailable();
      const { specimenId, timeZone, date } = sent.value;
      const upload = sentUpload(sent.value);
      const place = photoInput({ specimenId, timeZone, date }, upload.bytes);
      return run(photoStorage(media), upload, { userId, input: place, key });
    },
    ...(media ? { draft: photoDraft(pool, media, clock) } : {}),
  };
}

/**
 * The write tools of the care (US-KI-14) over the operations of the app's routes in `care` (KI-R10, FR-KI-14): planning a
 * treatment and ticking it off, confirming a care phase move, attaching a photo to a measurement and correcting one.
 */
export function careWriteSourceFor(pool: Pool, opt: CareWriteOptions): CareWriteSource {
  const treatments = treatmentOperations(pool, opt.clock);
  return {
    plan_treatment: writeRunnerOf(treatments.plan, pool),
    complete_treatment: writeRunnerOf(treatments.complete, pool),
    confirm_care_phase_move: writeRunnerOf(phaseOperations(pool, opt).confirm, pool),
    attach_measurement_photo: photoWrite(pool, opt),
    correct_measurement: writeRunnerOf(measurementEditFor(pool, opt.clock).correct, pool),
  };
}
