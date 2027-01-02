// The write tools of the care through the AI client (US-KI-14, KI-R10): planning a treatment and ticking it off (US-BEH-01,
// US-BEH-03), confirming the move of a care phase (US-PHA-03), the photo (US-WAC-06) and the correction (US-WAC-08) of a
// measurement. Meaning and limits of the fields stay with the operation (P-03).
import type { WriteSpec } from "./write-refs";

/** Each name is its operation in AI_OPERATION_CLASSES (class `write`, FR-KI-12). */
export const CARE_WRITES = [
  "plan_treatment",
  "complete_treatment",
  "confirm_care_phase_move",
  "attach_measurement_photo",
  "correct_measurement",
] as const;
export type CareWrite = (typeof CARE_WRITES)[number];

export const PLAN_WRITE = "plan_treatment" as const;
export const COMPLETE_WRITE = "complete_treatment" as const;
export const MOVE_WRITE = "confirm_care_phase_move" as const;
export const PHOTO_WRITE = "attach_measurement_photo" as const;
export const CORRECT_WRITE = "correct_measurement" as const;

/** The bounds of `treatment.plan` (TREATMENT_LIMITS) and `care.confirm_switch` (MAX_SWITCH); ai imports no care code. */
export const TREATED_MAX = 50;
export const MOVED_MAX = 100;

/**
 * A tick-off takes the day the keeper names (issue 3427); a draft without one gets the day it was sent. A move takes no date
 * argument, as the watering: the operation's `date` is the day a waiting write was made (US-QS-30).
 */
export const CARE_WRITE_SPECS: Readonly<Record<CareWrite, WriteSpec>> = {
  plan_treatment: {
    refs: { specimens: { kind: "specimen", to: "specimenIds", list: true, max: TREATED_MAX } },
    pass: ["reason", "agent", "date", "count", "intervalDays"],
  },
  complete_treatment: {
    refs: { treatment: { kind: "treatment", to: "id" } },
    pass: ["timeZone", "date"],
    draftDate: true,
    checksDraft: true,
  },
  confirm_care_phase_move: {
    refs: { specimens: { kind: "specimen", to: "specimenIds", list: true, max: MOVED_MAX } },
    pass: ["timeZone"],
    draftDate: true,
  },
  // `replace` is not passed on: replacing deletes the old photo for good, and a `write` is reversible (FR-KI-12).
  attach_measurement_photo: {
    refs: { specimen: { kind: "specimen", to: "specimenId" } },
    pass: ["timeZone", "date", "mimeType", "data"],
    draftDate: true,
  },
  // The specimen comes first: the measurement is looked up among its measurements only.
  correct_measurement: {
    refs: {
      specimen: { kind: "specimen", to: "specimenId" },
      measurement: { kind: "measurement", to: "measurementId" },
    },
    pass: ["timeZone", "date", "value"],
    checksDraft: true,
  },
};

const NAMES: ReadonlySet<string> = new Set(CARE_WRITES);
export const isCareWrite = (write: string): write is CareWrite => NAMES.has(write);
