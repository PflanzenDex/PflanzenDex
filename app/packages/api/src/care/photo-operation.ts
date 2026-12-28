import { createHash, randomUUID } from "node:crypto";
import {
  imageStorage,
  measurementPhoto,
  type ImageProcessor,
  type ObjectStore,
  type PhotoStorage,
} from "@pflanzendex/core";
import { MeasurementsPostgres, SpecimenPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

/** Object store and image processing of the measurement photos (TE-05). */
export interface MediaPorts {
  readonly store: ObjectStore;
  readonly processor: ImageProcessor;
}

/** Where a photo belongs, as a caller names it; the operation checks every value (P-03). */
export interface PhotoPlace {
  readonly specimenId: unknown;
  readonly timeZone: unknown;
  readonly date: unknown;
  readonly replace?: true | undefined;
}

/** The hash of a file: the repeat guard compares it, not megabytes of bytes (US-QS-03). */
export const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/**
 * The photo of a measurement (US-WAC-06), built once: the app's upload route and the AI client's write tool run this same
 * operation with the same storage, clock and input (KI-R10, FR-KI-14).
 */
export function measurementPhotoFor(
  pool: Pool,
  opt: { readonly storage: PhotoStorage; readonly clock: () => Date },
  upload: { readonly bytes: Uint8Array; readonly contentType: string },
) {
  return measurementPhoto({
    measurements: new MeasurementsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
    storage: opt.storage,
    newName: randomUUID,
    clock: opt.clock,
    upload,
  });
}

/** The storage behind the upload: the pipeline that removes EXIF and GPS and writes the thumbnail (QG-D3). */
export const photoStorage = (media: MediaPorts) => imageStorage(media);

/** The operation's input for an uploaded file. */
export const photoInput = (place: PhotoPlace, bytes: Uint8Array) => ({
  ...place,
  digest: digestOf(bytes),
});
