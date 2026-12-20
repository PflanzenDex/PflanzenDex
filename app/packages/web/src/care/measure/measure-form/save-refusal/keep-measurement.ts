import type { MeasurementRow } from "@pflanzendex/core";
import { isKeyConflict, savedOf, type ApiError } from "../../../../shared/data";
import type { MeasurementInput } from "../../../shared/api/measurements-api";

/** What a key conflict of a save offers (US-QS-03, #2460): to correct the saved measurement, or only to dismiss. */
export type KeepOffer = { kind: "keep"; saved: MeasurementRow } | { kind: "fixed" };

/** The measurement a key conflict says is saved, or `null` when the error carries no measurement of the shape we need. */
function savedMeasurement(error: ApiError): MeasurementRow | null {
  const v = savedOf(error);
  if (typeof v !== "object" || v === null) return null;
  if (!("id" in v) || typeof v.id !== "string") return null;
  if (!("value" in v) || typeof v.value !== "number") return null;
  if (!("date" in v) || typeof v.date !== "string") return null;
  if (!("quality" in v) || typeof v.quality !== "string") return null;
  return v as MeasurementRow;
}

/**
 * "Änderung sichern" for a key conflict of a measurement save (US-QS-03, #2460). `measurement.correct` changes the value and
 * the date of the saved measurement and nothing else. So the control is offered when the keeper's input differs from the
 * saved measurement in value or date only. When the quality or the note differs too, the control would drop part of the
 * change without a word (P-10): the banner stays dismiss-only and says that the two fields stay as saved.
 */
export function keepOffer(error: ApiError, input: MeasurementInput): KeepOffer | null {
  if (!isKeyConflict(error)) return null;
  const saved = savedMeasurement(error);
  if (!saved) return null;
  const same = saved.quality === input.quality && (saved.note ?? null) === (input.note ?? null);
  return same ? { kind: "keep", saved } : { kind: "fixed" };
}
