import type { Result } from "../../../../kernel";
import { plantPhotoFile, type PlantPhotoDependencies } from "../../../shared/plant-photo";
import type { MeasurementStore } from "../../types";

export interface PhotoFileDependencies extends PlantPhotoDependencies {
  readonly measurements: Pick<MeasurementStore, "list">;
}

/** The photo asked for: the measurement of a specimen, in the sizes asked (none means the stored copy, NFR-12). */
export interface PhotoTarget {
  readonly specimenId: string;
  readonly measurementId: string;
  readonly sizes?: readonly string[];
}

/**
 * The cleaned photo of a measurement (US-WAC-05, private by default P-05): only for the owner of the specimen. A
 * foreign specimen looks like a missing one (P-04); a measurement without a photo is `photo_not_found`. `sizes` picks
 * the thumbnail for tiles and cards (NFR-12); without it the stored copy is answered, as the AI assessment reads it.
 */
export function measurementPhotoFile(
  deps: PhotoFileDependencies,
  userId: string,
  target: PhotoTarget,
): Promise<Result<{ readonly bytes: Uint8Array; readonly contentType: string }>> {
  return plantPhotoFile(deps, userId, target, {
    missing: "measurement.photo_not_found",
    nameOf: async (specimenId) =>
      (await deps.measurements.list(userId, specimenId)).find(
        (m) => m.id === target.measurementId.toLowerCase(),
      )?.photo,
  });
}
