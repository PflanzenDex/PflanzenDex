import {
  defineOperation,
  appError,
  choiceField,
  failed,
  idField,
  localToday,
  ok,
  orNull,
  shape,
  textField,
  timeZoneField,
} from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import { dateField, gridField, photoNameField } from "../../shared/fields";
import {
  MEASUREMENT_LIMITS,
  QUALITIES,
  RATED_BY,
  type MeasurementStore,
  type RestoreValues,
} from "../types";
import { FUTURE_DATE, openSpecimen } from "./guard";

export interface RestoreDependencies {
  readonly measurements: Pick<MeasurementStore, "restore">;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

// The snapshot of `measurement.delete`, sent back by the client; the time zone decides whether the date is in the future.
const schema = shape({
  id: idField("id"),
  specimenId: idField("specimenId"),
  timeZone: timeZoneField("timeZone"),
  date: dateField("date"),
  value: gridField("value", MEASUREMENT_LIMITS.value, MEASUREMENT_LIMITS.step),
  quality: choiceField("quality", QUALITIES),
  note: orNull(textField("note", MEASUREMENT_LIMITS.note)),
  ratedBy: choiceField("ratedBy", RATED_BY),
  photo: orNull(photoNameField("photo")),
});

/**
 * Takes back a deleted measurement with its id and values (US-WAC-08). The snapshot is validated like a new
 * measurement, so a tampered snapshot is refused (P-03). Only a measurement the account deleted can come back: any
 * other id gives `measurement.not_found`, and so does a deleted row of another account (P-04). A same-day restore is
 * accepted: a day may hold several measurements (FR-WAC-07). An id that exists again, of any account, gives
 * `measurement.exists` and writes nothing; a specimen that is not the account's, or archived, is refused as in
 * `measurement.record`.
 */
export const measurementRestore = (deps: RestoreDependencies) =>
  defineOperation({
    name: "measurement.restore",
    schema,
    run: async ({ userId }, input) => {
      const open = await openSpecimen(deps.specimens, userId, input.specimenId);
      if (!open.ok) return open;
      const today = localToday(deps.clock(), input.timeZone);
      if (input.date > today) return FUTURE_DATE;
      // The photo and the first-created time come from the deleted row, and the rating is the keeper's as in
      // `measurement.record`: the snapshot is not a way to store a photo name or an AI rating.
      const values: RestoreValues = {
        id: input.id,
        specimenId: input.specimenId,
        date: input.date,
        value: input.value,
        quality: input.quality,
        note: input.note,
        ratedBy: "keeper",
      };
      const restored = await deps.measurements.restore(userId, values);
      if (restored === "not_found") return failed(appError("measurement.not_found"));
      if (restored === "specimen_unknown") return failed(appError("specimen.not_found"));
      if (restored === "id_taken") return failed(appError("measurement.exists"));
      return ok(restored);
    },
  });

export { schema as measurementRestoreSchema };
