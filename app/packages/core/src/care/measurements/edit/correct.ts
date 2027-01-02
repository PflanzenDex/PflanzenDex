import {
  defineOperation,
  appError,
  failed,
  localToday,
  idField,
  ok,
  shape,
  timeZoneField,
  type Result,
} from "../../../kernel";
import type { SpecimenStore } from "../../../collection";
import { dateField, gridField } from "../../shared/fields";
import { MEASUREMENT_LIMITS, type MeasurementStore } from "../types";
import { FUTURE_DATE, editableMeasurement } from "./guard";

export interface CorrectDependencies {
  readonly measurements: Pick<MeasurementStore, "get" | "correct">;
  readonly specimens: Pick<SpecimenStore, "find">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

// The same validation as `measurement.record` for date and value; quality, note and photo are not part of a correction.
const schema = shape({
  specimenId: idField("specimenId"),
  measurementId: idField("measurementId"),
  timeZone: timeZoneField("timeZone"),
  date: dateField("date"),
  value: gridField("value", MEASUREMENT_LIMITS.value, MEASUREMENT_LIMITS.step),
});

interface CheckDependencies extends Pick<CorrectDependencies, "specimens" | "clock"> {
  readonly measurements: Pick<MeasurementStore, "get">;
}

/** The measurement to correct, or the refusal of the operation: not found, an archived plant, a day after today. */
async function correctable(
  deps: CheckDependencies,
  userId: string,
  input: {
    readonly specimenId: string;
    readonly measurementId: string;
    readonly timeZone: string;
    readonly date: string;
  },
) {
  const current = await editableMeasurement(deps, userId, input.specimenId, input.measurementId);
  if (!current.ok) return current;
  return input.date > localToday(deps.clock(), input.timeZone) ? FUTURE_DATE : current;
}

/** What the operation would refuse, without writing: asked before a correction of an AI client becomes a draft (US-KI-14). */
export const measurementCorrectCheck =
  (deps: CheckDependencies) =>
  async (userId: string, input: unknown): Promise<Result<unknown>> => {
    const r = schema(input);
    return r.ok ? correctable(deps, userId, r.value) : r;
  };

/**
 * Corrects the date and the value of a measurement (US-WAC-08): a typo in the value or the day is set right, the
 * history of growth follows (it is derived, P-01). The id stays, quality, note, photo and rater are kept. A date in the
 * future is refused, as in `measurement.record`. A foreign or unknown measurement gives `measurement.not_found` (P-04).
 */
export const measurementCorrect = (deps: CorrectDependencies) =>
  defineOperation({
    name: "measurement.correct",
    schema,
    run: async ({ userId }, input) => {
      const current = await correctable(deps, userId, input);
      if (!current.ok) return current;
      const row = await deps.measurements.correct(userId, input.measurementId, {
        date: input.date,
        value: input.value,
      });
      return row ? ok(row) : failed(appError("measurement.not_found"));
    },
  });

export { schema as measurementCorrectSchema };
