import {
  defineOperation,
  appError,
  failed,
  idField,
  shape,
  ok,
  orNull,
  textField,
  choiceField,
  timeZoneField,
} from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import { datedPlant } from "../../shared/dated-plant";
import { dateField, gridField } from "../../shared/fields";
import { MEASUREMENT_LIMITS, QUALITIES } from "../types";
import type { MeasurementStore } from "../types";

export interface RecordDependencies {
  readonly measurements: MeasurementStore;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

// The time zone comes from the profile (US-ACC-02), with the device zone as fallback; it determines "today".
const schema = shape({
  specimenId: idField("specimenId"),
  timeZone: timeZoneField("timeZone"),
  date: orNull(dateField("date")),
  value: gridField("value", MEASUREMENT_LIMITS.value, MEASUREMENT_LIMITS.step),
  quality: orNull(choiceField("quality", QUALITIES)),
  note: orNull(textField("note", MEASUREMENT_LIMITS.note)),
});

const future = failed(
  appError("input.invalid", { details: [{ field: "date", code: "input.invalid" }] }),
);

/**
 * Records a measurement (US-WAC-01). The date defaults to today in the user's time zone and can be changed
 * (back-filling); a date in the future is rejected (assumption: a typo in the year would distort every later rate).
 * Without a statement the quality is `healthy` (US-WAC-02). A foreign or unknown specimen looks the same:
 * `specimen.not_found`, nothing is written (P-04). The photo is still missing (media processing, FR-WAC-09).
 */
export const measurementRecord = (deps: RecordDependencies) =>
  defineOperation({
    name: "measurement.record",
    schema,
    run: async ({ userId }, input) => {
      const plant = await datedPlant(deps, userId, input, future);
      if (!plant.ok) return plant;
      const { specimen, date } = plant.value;
      const r = await deps.measurements.create(userId, {
        specimenId: specimen.id,
        date,
        value: input.value,
        quality: input.quality ?? "healthy",
        note: input.note,
        ratedBy: "keeper",
      });
      return r === "specimen_unknown" ? failed(appError("specimen.not_found")) : ok(r);
    },
  });

export { schema as measurementRecordSchema };
