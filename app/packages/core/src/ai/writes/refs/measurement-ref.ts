// A measurement of a named specimen (US-WAC-08, FR-KI-15): by its id or by the day it is saved under.
import { failed, isId, ok, type Result } from "../../../kernel";
import {
  nearestNames,
  normalizeName,
  referenceError,
  resolveName,
  type Named,
} from "../../reads/naming";
import type { CollectionReadSource } from "../../reads/types";

/** What a correction changes of a measurement (US-WAC-08). */
export interface MeasurementItem {
  readonly id: string;
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly date: string;
  readonly value: number;
}

const NOT_FOUND = "measurement.not_found";

/** The measurements of a specimen of the account; none for a foreign or unknown one (P-04). */
export async function measurementsOf(
  source: Pick<CollectionReadSource, "measurements">,
  userId: string,
  specimenId: string,
): Promise<readonly MeasurementItem[]> {
  const read = await source.measurements(userId, specimenId);
  return (read?.measurements ?? []) as readonly MeasurementItem[];
}

/** A measurement answers to its day; with several on one day the value tells them apart (FR-WAC-07). */
const labelled = (m: MeasurementItem): Named => {
  const label = `${m.date}: ${m.value}`;
  return { id: m.id, label, names: [m.date, label] };
};

/**
 * Only a whole day (or the whole label of a candidate) names a measurement: a part of a date would pick one the keeper did
 * not mean (KI-R4).
 */
export function measurementRef(
  items: readonly MeasurementItem[],
  field: string,
  value: string,
): Result<string> {
  const all = items.map(labelled);
  const wanted = normalizeName(value);
  const matches = (i: Named) =>
    isId(value)
      ? i.id === value.toLowerCase()
      : i.names.some((name) => normalizeName(name) === wanted);
  const hits = all.filter(matches);
  const [first] = hits;
  if (first && hits.length === 1) return ok(first.id);
  if (first) {
    const several = resolveName(hits, value);
    if (several.kind === "ambiguous") return failed(referenceError(several, field, NOT_FOUND));
  }
  const nearest = isId(value) ? [] : nearestNames(all, wanted);
  return failed(referenceError({ kind: "none", nearest }, field, NOT_FOUND));
}
