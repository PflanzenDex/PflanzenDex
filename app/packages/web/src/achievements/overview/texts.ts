// German texts of the achievements (UI language rule), by the stable keys of the definitions (DM-ACH-01).
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./overview.de.json";

const ui = texts(table);

export const ACHIEVEMENT_NAMES: Record<string, string> = {
  "first-measurement-photo": ui("name.firstMeasurementPhoto"),
  "cutting-rooted": ui("name.cuttingRooted"),
  "treatment-completed": ui("name.treatmentCompleted"),
  "through-dormancy": ui("name.throughDormancy"),
  "healthy-for-a-year": ui("name.healthyForAYear"),
  "first-handover": ui("name.firstHandover"),
};

export const GROUP_TITLES: Record<string, string> = {
  care: ui("group.care"),
  growth: ui("group.growth"),
  swapping: ui("group.swapping"),
  collecting: ui("group.collecting"),
};

/** The one action that would fulfil an open achievement (P-09); the specimen name is added where one is meant. */
export function nextStepText(key: string, specimenName: string | null): string {
  switch (key) {
    case "first-measurement-photo.next":
      return ui("next.firstMeasurementPhoto");
    case "cutting-rooted.next":
      return ui("next.cuttingRooted");
    case "treatment-completed.next":
      return specimenName
        ? ui("next.treatmentCompletedFor", { name: specimenName })
        : ui("next.treatmentCompletedAny");
    case "through-dormancy.next":
      return ui("next.throughDormancy");
    case "healthy-for-a-year.next":
      return ui("next.healthyForAYear");
    case "first-handover.next":
      return ui("next.firstHandover");
    default:
      return ui("next.none");
  }
}

/** What data is missing for an open achievement: a gap, never a failure (P-08). */
export const MISSING_TEXTS: Record<string, string> = {
  no_measurements: ui("missing.noMeasurements"),
  no_photo: ui("missing.noPhoto"),
  too_few_measurements: ui("missing.tooFewMeasurements"),
  no_treatment: ui("missing.noTreatment"),
  no_catch_date: ui("missing.noCatchDate"),
  no_specimen: ui("missing.noSpecimen"),
  no_dormancy_period: ui("missing.noDormancyPeriod"),
};

/** `2026-07-02` becomes `02.07.2026`: pure text, no time zone is involved (NFR-08). */
export const germanDate = (date: string): string => date.split("-").reverse().join(".");
