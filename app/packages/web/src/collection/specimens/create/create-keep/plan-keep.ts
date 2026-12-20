import { SPECIMEN_STATUS_CUTTING, SPECIMEN_STATUS_PLANT, type Specimen } from "@pflanzendex/core";
import { isKeyConflict, savedOf, type ApiError } from "../../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import type { CreateInput } from "../create-input";
import table from "./create-keep.de.json";

const t = texts(table);

/** A field of the create form, named in the notices of "Änderung sichern" (US-QS-03, #2461). */
export type KeepField =
  "marker" | "location" | "lightZone" | "catchDate" | "cutting" | "otherMarkers";

/** One call of an existing setter that brings a field of the saved plant to the keeper's value. */
export type KeepStep =
  | { field: "marker"; marker: string }
  | { field: "location"; locationId: string }
  | { field: "lightZone"; lightZoneId: string | null }
  | { field: "catchDate"; catchDate: string };

/**
 * What "Änderung sichern" of a plant create would do (US-QS-03, #2461): `steps` are the setters for the fields where the
 * keeper's form differs from the saved plant; `fixed` are the fields that differ but have no setter after the create.
 */
export type KeepPlan = { steps: readonly KeepStep[]; fixed: readonly KeepField[] };

/** What a key conflict of a create offers: the setters, or only a line that says what cannot change after the create. */
export type KeepOffer = { kind: "keep"; saved: Specimen } | { kind: "fixed"; text: string };

/** The names of fields, as the notices of the banner write them. */
export const fieldNames = (fields: readonly KeepField[]): string =>
  fields.map((field) => t(field)).join(", ");

/** The plant a key conflict says is saved, or `null` when the error carries none of the shape we need. */
export function savedSpecimen(error: ApiError): Specimen | null {
  const v = savedOf(error);
  if (typeof v !== "object" || v === null) return null;
  if (!("id" in v) || typeof v.id !== "string") return null;
  if (!("name" in v) || typeof v.name !== "string") return null;
  if (
    !("status" in v) ||
    (v.status !== SPECIMEN_STATUS_PLANT && v.status !== SPECIMEN_STATUS_CUTTING)
  )
    return null;
  return v as Specimen;
}

/** The difference of one field: a setter that fixes it, the field when no setter exists, or nothing. */
type Diff = KeepStep | KeepField | null;

const markerDiff = (input: CreateInput, saved: Specimen): Diff => {
  if (input.marker === undefined) return saved.marker === null ? null : "marker";
  return input.marker === saved.marker ? null : { field: "marker", marker: input.marker };
};

const locationDiff = (input: CreateInput, saved: Specimen): Diff => {
  if (input.locationId === undefined) return saved.locationId === null ? null : "location";
  return input.locationId === saved.locationId
    ? null
    : { field: "location", locationId: input.locationId };
};

const lightZoneDiff = (input: CreateInput, saved: Specimen): Diff => {
  const zone = input.lightZoneId ?? null;
  return zone === (saved.lightZoneId ?? null) ? null : { field: "lightZone", lightZoneId: zone };
};

const catchDateDiff = (input: CreateInput, saved: Specimen, today: string): Diff => {
  const date = input.catchDate ?? today;
  return date === saved.caughtAt ? null : { field: "catchDate", catchDate: date };
};

/** The fields of the create that no setter can change afterwards. */
function fixedFields(input: CreateInput, saved: Specimen): KeepField[] {
  const fixed: KeepField[] = [];
  if ((input.status ?? SPECIMEN_STATUS_PLANT) !== saved.status) fixed.push("cutting");
  if ((input.markers?.length ?? 0) > 0) fixed.push("otherMarkers");
  return fixed;
}

/**
 * Compares the keeper's form (what the create would send) with the saved plant. Only the setters that exist are used
 * (`specimen.mark`, `specimen.correct_catch_date`, `specimen.set_location`, `specimen.set_light_zone`); a difference in a
 * field that has none (the cutting status, the markers of the other plants, a marker or a location that the keeper took
 * away) goes to `fixed`, so the change is never half saved without a word (P-10). A catch date that the keeper did not
 * choose is today's date, as the create would take it (FR-BES-04); the species is fixed by the sheet.
 */
export function planKeep(input: CreateInput, saved: Specimen, today: string): KeepPlan {
  const steps: KeepStep[] = [];
  const fixed = fixedFields(input, saved);
  const diffs = [
    markerDiff(input, saved),
    locationDiff(input, saved),
    lightZoneDiff(input, saved),
    catchDateDiff(input, saved, today),
  ];
  for (const diff of diffs) {
    if (diff === null) continue;
    if (typeof diff === "string") fixed.push(diff);
    else steps.push(diff);
  }
  return { steps, fixed };
}

/** "Änderung sichern" for a key conflict of a plant create, or the line why there is none (US-QS-03, #2461). */
export function keepOffer(error: ApiError, input: CreateInput, today: string): KeepOffer | null {
  if (!isKeyConflict(error)) return null;
  const saved = savedSpecimen(error);
  if (!saved) return null;
  const plan = planKeep(input, saved, today);
  if (plan.fixed.length > 0)
    return { kind: "fixed", text: t("fixed", { fields: fieldNames(plan.fixed) }) };
  return plan.steps.length > 0 ? { kind: "keep", saved } : null;
}
