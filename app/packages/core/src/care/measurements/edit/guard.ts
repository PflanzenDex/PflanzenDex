import { appError, failed, ok, type Result } from "../../../kernel";
import { SPECIMEN_STATUS_ARCHIVED, type SpecimenStore } from "../../../collection";
import type { MeasurementRow, MeasurementStore } from "../types";

/** A date in the future is refused for every write of a measurement date (as in `measurement.record`). */
export const FUTURE_DATE = failed(
  appError("input.invalid", { details: [{ field: "date", code: "input.invalid" }] }),
);

/**
 * The specimen must belong to the account and must not be archived (the same rule as `measurement.record`, US-WAC-01).
 * A foreign or unknown specimen gives `specimen.not_found` for both (P-04).
 */
export async function openSpecimen(
  specimens: Pick<SpecimenStore, "find">,
  userId: string,
  specimenId: string,
): Promise<Result<void>> {
  const specimen = await specimens.find(userId, specimenId);
  if (!specimen) return failed(appError("specimen.not_found"));
  if (specimen.status === SPECIMEN_STATUS_ARCHIVED) return failed(appError("specimen.archived"));
  return ok(undefined);
}

/**
 * The measurement to correct or delete (US-WAC-08). It must be the account's and belong to the named specimen; a
 * foreign, unknown or other-specimen measurement gives the same `measurement.not_found` (P-04). Then the specimen is
 * checked like in `openSpecimen`.
 */
export async function editableMeasurement(
  deps: {
    readonly measurements: Pick<MeasurementStore, "get">;
    readonly specimens: Pick<SpecimenStore, "find">;
  },
  userId: string,
  specimenId: string,
  measurementId: string,
): Promise<Result<MeasurementRow>> {
  const row = await deps.measurements.get(userId, measurementId);
  if (!row || row.specimenId !== specimenId) return failed(appError("measurement.not_found"));
  const open = await openSpecimen(deps.specimens, userId, specimenId);
  return open.ok ? ok(row) : open;
}
