import {
  defineOperation,
  appError,
  booleanField,
  described,
  failed,
  idField,
  jsonSchemaOf,
  shape,
  ok,
  orNull,
  textField,
  choiceField,
  timeZoneField,
  type Result,
  type Schema,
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
const fields = shape({
  specimenId: idField("specimenId"),
  timeZone: timeZoneField("timeZone"),
  date: orNull(dateField("date")),
  value: gridField("value", MEASUREMENT_LIMITS.value, MEASUREMENT_LIMITS.step),
  quality: orNull(choiceField("quality", QUALITIES)),
  note: orNull(textField("note", MEASUREMENT_LIMITS.note)),
  qualityJudgedByAi: orNull(booleanField("qualityJudgedByAi")),
});

type Valid<S> = S extends Schema<infer T> ? T : never;
/** The checked input; the declaration stands in it only when it is `true`. */
type RecordInput = Omit<Valid<typeof fields>, "qualityJudgedByAi"> & {
  readonly qualityJudgedByAi?: true;
};

const invalid = (field: string) =>
  failed(appError("input.invalid", { details: [{ field, code: "input.invalid" }] }));
const future = invalid("date");

/**
 * The check of a measurement. `qualityJudgedByAi` is the declaration of an AI client that it judged the quality itself
 * (US-KI-14): it needs a quality. A call without it keeps the input it always had, so an idempotency key from before
 * still repeats (US-QS-03).
 */
const schema: Schema<RecordInput> = described(
  (input: unknown): Result<RecordInput> => {
    const r = fields(input);
    if (!r.ok) return r;
    const { qualityJudgedByAi, ...given } = r.value;
    if (qualityJudgedByAi !== true) return ok(given);
    return given.quality === null ? invalid("quality") : ok({ ...given, qualityJudgedByAi });
  },
  () => jsonSchemaOf(fields) ?? {},
);

/**
 * Records a measurement (US-WAC-01). The date defaults to today in the user's time zone and can be changed
 * (back-filling); a date in the future is rejected (assumption: a typo in the year would distort every later rate).
 * Without a statement the quality is `healthy` (US-WAC-02). A foreign or unknown specimen looks the same:
 * `specimen.not_found`, nothing is written (P-04). A quality the AI judged is stored as "AI suggestion accepted"
 * (US-KI-14): such a call of an AI client reaches this operation only when the keeper adopts its draft. The photo is still missing (media processing, FR-WAC-09).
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
        ratedBy: input.qualityJudgedByAi ? "ai_adopted" : "keeper",
      });
      return r === "specimen_unknown" ? failed(appError("specimen.not_found")) : ok(r);
    },
  });

/**
 * What the operation would refuse, without writing: the input, a foreign or archived plant and a future day. An AI client
 * learns it before its draft is stored, because a draft the keeper cannot adopt is none (US-KI-14, US-KI-03).
 */
export const measurementRecordCheck =
  (deps: Pick<RecordDependencies, "specimens" | "clock">) =>
  async (userId: string, input: unknown): Promise<Result<unknown>> => {
    const r = schema(input);
    return r.ok ? datedPlant(deps, userId, r.value, future) : r;
  };

export { schema as measurementRecordSchema };
