import type {
  LightLocation,
  TreatmentRow,
  MeasurementRow,
  CarePhase,
  NextPhaseChange,
  Quality,
  GrowthMeasure,
  VariegationEventType,
} from "@pflanzendex/core";

import { UNKNOWN, dateText, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./shared.de.json";

export { UNKNOWN, dateText, valueText };

const ui = texts(table);

export const MASS_NAME: Record<GrowthMeasure, string> = {
  height: ui("growth.height"),
  rosette_diameter: ui("growth.rosetteDiameter"),
  shoot_length: ui("growth.shootLength"),
  leaf_length: ui("growth.leafLength"),
};

export const massName = (m: GrowthMeasure | null): string => (m ? MASS_NAME[m] : UNKNOWN);

export const QUALITY_NAME: Record<Quality, string> = {
  healthy: ui("quality.healthy"),
  etiolated: ui("quality.etiolated"),
  conspicuous: ui("quality.conspicuous"),
};

/** The German name of a variegation event (US-VAR-07); the stored codes never change (DM-VAR-04). */
export const VARIEGATION_TYPE_NAME: Record<VariegationEventType, string> = {
  reverted_green_leaf: ui("variegation.revertedGreenLeaf"),
  all_white_leaf: ui("variegation.allWhiteLeaf"),
  half_moon_leaf: ui("variegation.halfMoonLeaf"),
  cut_back_node: ui("variegation.cutBackNode"),
  variegated_leaf: ui("variegation.variegatedLeaf"),
};

export const measurementText = (m: Pick<MeasurementRow, "value" | "date">): string =>
  ui("measure.at", { value: valueText(m.value), date: dateText(m.date) });

export const PHASE_TEXT: Record<CarePhase, string> = {
  dormancy: ui("phase.dormancy"),
  growth: ui("phase.growth"),
};

/** Up to this many days ahead the forecast names the distance in days (US-PHA-04). */
const NEAR_DAYS = 14;

/** "heute", "in 5 Tagen (10.10.2026)" up to 14 days ahead, otherwise only the date (US-PHA-04). */
export function changeWhenText(change: NextPhaseChange): string {
  if (change.days === 0) return ui("when.today");
  const date = dateText(change.date);
  if (change.days > NEAR_DAYS) return date;
  return ui(change.days === 1 ? "when.day" : "when.days", { n: change.days, date });
}

/** "Nächster Wechsel zur Ruhephase: heute"; without a change in this and the next year it says so (P-08). */
export const nextChangeText = (change: NextPhaseChange | null): string =>
  change === null
    ? ui("next.none")
    : ui("next.change", { phase: PHASE_TEXT[change.phase], when: changeWhenText(change) });

export const locationText = (locations: readonly LightLocation[], id: string | null): string =>
  id === null ? UNKNOWN : (locations.find((s) => s.id === id)?.name ?? UNKNOWN);

/** "3 Termine für 1 Pflanze geplant." and where to see them (P-09). */
export function treatmentsPlannedText(rows: readonly TreatmentRow[]): string {
  const specimens = new Set(rows.map((r) => r.specimenId)).size;
  const dates = rows.length === 1 ? ui("treat.one") : ui("treat.many", { n: rows.length });
  const forWhom = specimens === 1 ? ui("treat.plantOne") : ui("treat.plantMany", { n: specimens });
  return ui("treat.text", { dates, plants: forWhom });
}
