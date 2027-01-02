import {
  COURSE_DEFAULTS,
  MEASUREMENT_LIMITS,
  QUALITIES,
  TREATMENT_LIMITS,
} from "@pflanzendex/core";
import { z } from "zod";
import { texts } from "@/shared/lib/text-rules/texts";
import { parseNumber } from "@/shared/lib/text-rules/typed-number";
import { requiredDate } from "@/shared/ui/input.date-schema";
import type { MeasurementInput } from "./api/measurements-api";
import type { TreatmentInput } from "./api/treatments-api";
import table from "./shared.de.json";

const ui = texts(table);

/**
 * The form to record a measurement (US-WAC-01, DS-47): fast feedback per field in German, so a typo does not occupy
 * the server first. The server operation validates again (P-03). The date stays a `YYYY-MM-DD` string. An emptied
 * date (or a typed one that is no real day, which the date field hands on as typed) is refused here (P-10): the server
 * would otherwise take a missing date for today without a word.
 */
const NUMBER_ERROR = ui("schema.number");
const STEP_ERROR = ui("schema.step");

export const measurementSchema = z.object({
  value: z.string().superRefine((text, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const value = parseNumber(text);
    const { min, max } = MEASUREMENT_LIMITS.value;
    if (Number.isNaN(value) || value < min || value > max) return issue(NUMBER_ERROR);
    if (!Number.isInteger(value / MEASUREMENT_LIMITS.step)) issue(STEP_ERROR);
  }),
  date: requiredDate(ui("dateMissing")),
  quality: z.enum(QUALITIES, { error: ui("schema.quality") }),
  note: z.string(),
});
export type MeasurementFields = z.infer<typeof measurementSchema>;

/** The input to send; the fields passed the schema, so the number and the date are valid. */
export function toMeasurementInput(f: MeasurementFields): MeasurementInput {
  const note = f.note.trim();
  return {
    value: parseNumber(f.value),
    quality: f.quality,
    date: f.date,
    ...(note ? { note } : {}),
  };
}

export const measurementDefaults = (today: string): MeasurementFields => ({
  value: "",
  date: today,
  quality: "healthy",
  note: "",
});

const whole = (text: string, limits: { min: number; max: number }): number | null => {
  const n = Number(text);
  return /^\d+$/.test(text.trim()) && n >= limits.min && n <= limits.max ? n : null;
};

const COUNT = TREATMENT_LIMITS.courseCount;
const INTERVAL = TREATMENT_LIMITS.courseInterval;

/**
 * The form "Behandlung planen" (US-BEH-01, DS-47): one or several specimens, a reason, an optional agent, the first
 * date and, for a course, N dates at T days. Count and interval only count when "Kur planen" is on.
 */
export const treatmentSchema = z
  .object({
    specimenIds: z.array(z.string()).min(1, ui("plantsMissing")),
    reason: z.string().trim().min(1, ui("schema.reason")),
    agent: z.string(),
    date: requiredDate(ui("schema.firstDate")),
    isCourse: z.boolean(),
    count: z.string(),
    intervalDays: z.string(),
  })
  .superRefine(
    (f, ctx) => {
      if (!f.isCourse) return;
      if (whole(f.count, COUNT) === null)
        ctx.addIssue({
          code: "custom",
          path: ["count"],
          message: ui("schema.count", { min: COUNT.min, max: COUNT.max }),
        });
      if (whole(f.intervalDays, INTERVAL) === null)
        ctx.addIssue({
          code: "custom",
          path: ["intervalDays"],
          message: ui("schema.interval", { min: INTERVAL.min, max: INTERVAL.max }),
        });
    },
    // Also while a field above is wrong: a refused send marks every field in the same round (SG-FORM-05, Q-61).
    { when: () => true },
  );
export type TreatmentFields = z.infer<typeof treatmentSchema>;

export const treatmentDefaults = (today: string): TreatmentFields => ({
  specimenIds: [],
  reason: "",
  agent: "",
  date: today,
  isCourse: false,
  count: String(COURSE_DEFAULTS.count),
  intervalDays: String(COURSE_DEFAULTS.intervalDays),
});

/** The input to send; the fields passed the schema, so count and interval are valid when it is a course. */
export function toTreatmentInput(f: TreatmentFields): TreatmentInput {
  const agent = f.agent.trim();
  const base = {
    specimenIds: f.specimenIds,
    reason: f.reason.trim(),
    date: f.date,
    ...(agent ? { agent } : {}),
  };
  if (!f.isCourse) return base;
  return {
    ...base,
    course: { count: Number(f.count), intervalDays: Number(f.intervalDays) },
  };
}
