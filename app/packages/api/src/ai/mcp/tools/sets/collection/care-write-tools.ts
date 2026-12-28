// Write tools of the care (US-KI-14): treatments (US-BEH-01, US-BEH-03), the move of a care phase (US-PHA-03) and the photo
// of a measurement (US-WAC-06). Each one runs the operation of the app's form through its route (KI-R10); the input schema
// comes from the operation's check (`writeTool`).
import {
  COURSE_DEFAULTS,
  phaseSwitchSchema,
  treatmentCompleteSchema,
  treatmentPlanSchema,
} from "@pflanzendex/core";
import { photoSendSchema } from "../../../../drafts/photo-input";
import type { McpTool } from "../../schema";
import { REF, TZ } from "./collection-tools";
import { writeTool } from "./write-tool";

const ALL_OR_NOTHING =
  "One specimen that is unknown, foreign or archived refuses the whole call and nothing is written.";
const SPECIMENS = (what: string, max: number) =>
  `The specimens ${what}, 1 to ${max}, each by id or readable name (e.g. 'Aloe vera – blau').`;
const DRAFT_DAY = "A draft keeps the keeper's local date on the day it was sent.";

const planned = writeTool("the planned treatments");
const treated = writeTool("the treatment");
const moved = writeTool("the specimens with their location");
const attached = writeTool("the measurement that got the photo");

export const CARE_WRITE_TOOLS: readonly McpTool[] = [
  planned("plan_treatment", {
    title: "Plan a treatment",
    description:
      "Plans a treatment of one or several specimens like the form of the app: one date, or a course of several dates " +
      `when count or intervalDays is given (the other one then defaults to ${COURSE_DEFAULTS.count} dates, ` +
      `${COURSE_DEFAULTS.intervalDays} days apart). ${ALL_OR_NOTHING} A missed treatment may lie in the past; tick it ` +
      "off with complete_treatment.",
    check: treatmentPlanSchema,
    fields: {
      specimens: SPECIMENS("to treat", 50),
      reason: "Why it is treated, as the keeper says it, e.g. 'Wollläuse'.",
      agent:
        "What it is treated with, e.g. 'Neemöl'; omitted or null when not named (never guess).",
      date: "Day of the (first) treatment, YYYY-MM-DD.",
      count: "Number of dates of a course, 1 to 20; omit it for a single treatment.",
      intervalDays: "Days between two dates of a course, 1 to 365; omit it for a single treatment.",
    },
  }),
  treated("complete_treatment", {
    title: "Tick off a treatment",
    description:
      "Ticks a treatment off as done today in the keeper's time zone, like 'Erledigt' in the app. A treatment that is " +
      `done already keeps its first date (changed: false). ${DRAFT_DAY}`,
    check: treatmentCompleteSchema,
    fields: {
      treatment: REF(
        "treatment, from list_open_treatments; the name is specimen: reason, due date",
        "Aloe vera – blau: Wollläuse, 2026-12-20",
      ),
      timeZone: TZ,
    },
  }),
  moved("confirm_care_phase_move", {
    title: "Confirm a care phase move",
    description:
      "Records that the specimens now stand at the target location of today's care phase (list_care_phases, " +
      "targetLocationId). The app derives the target from the keeper's care profile, so the call names none; an unknown " +
      `target is refused (care.target_unknown). To move a plant elsewhere use set_specimen_location. ${ALL_OR_NOTHING} ` +
      DRAFT_DAY,
    check: phaseSwitchSchema,
    fields: { specimens: SPECIMENS("that were moved", 100), timeZone: TZ },
  }),
  attached("attach_measurement_photo", {
    title: "Attach a photo to a measurement",
    description:
      "Attaches a photo to the measurement of a specimen on a day (record_measurement first; a drafted one only after the keeper adopted it), like the upload in the " +
      "app: at most 15 MB, turned upright, shrunk, stored without EXIF and GPS data. The measurement must exist " +
      "(measurement.not_found) and have no photo (measurement.photo_exists): only the keeper replaces one, in the app. " +
      "Send an image the keeper gave you, never a generated or a found one.",
    check: photoSendSchema,
    fields: {
      specimen: REF("specimen (species name with marker)", "Aloe vera – blau"),
      timeZone: TZ,
      date: "Day of the measurement, YYYY-MM-DD, not after today; omitted means today.",
      mimeType: "Type of the image.",
      data: "The image file as base64 text (standard alphabet, padded, no line breaks, no data: prefix).",
    },
  }),
];
