import type {
  LightLocation,
  TreatmentRow,
  MeasurementRow,
  CarePhase,
  NextPhaseChange,
  Quality,
  GrowthMeasure,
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
  healthy: "Gesund",
  etiolated: "Vergeilt/dünn",
};

export const measurementText = (m: MeasurementRow): string =>
  `${valueText(m.value)} am ${dateText(m.date)}`;

export const PHASE_TEXT: Record<CarePhase, string> = {
  dormancy: "Ruhephase",
  growth: "Wachstumsphase",
};

/** Up to this many days ahead the forecast names the distance in days (US-PHA-04). */
const NEAR_DAYS = 14;

/** "heute", "in 5 Tagen (10.10.2026)" up to 14 days ahead, otherwise only the date (US-PHA-04). */
export function changeWhenText(change: NextPhaseChange): string {
  if (change.days === 0) return "heute";
  const date = dateText(change.date);
  if (change.days > NEAR_DAYS) return date;
  return `in ${change.days} ${change.days === 1 ? "Tag" : "Tagen"} (${date})`;
}

/** "Nächster Wechsel zur Ruhephase: heute"; without a change in this and the next year it says so (P-08). */
export const nextChangeText = (change: NextPhaseChange | null): string =>
  change === null
    ? "Nächster Phasenwechsel: keiner in diesem und im nächsten Jahr."
    : `Nächster Wechsel zur ${PHASE_TEXT[change.phase]}: ${changeWhenText(change)}`;

export const locationText = (locations: readonly LightLocation[], id: string | null): string =>
  id === null ? UNKNOWN : (locations.find((s) => s.id === id)?.name ?? UNKNOWN);

/** "3 Termine für 1 Pflanze geplant." and where to see them (P-09). */
export function treatmentsPlannedText(rows: readonly TreatmentRow[]): string {
  const specimens = new Set(rows.map((r) => r.specimenId)).size;
  const dates = rows.length === 1 ? "1 Termin" : `${rows.length} Termine`;
  const forWhom = specimens === 1 ? "1 Pflanze" : `${specimens} Pflanzen`;
  return `${dates} für ${forWhom} geplant. Den nächsten Termin siehst du auf der Karte in der Sammlung.`;
}
