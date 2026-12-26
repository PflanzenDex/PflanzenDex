import type { CreateFields } from "../model/schemas";

export interface CreateInput {
  marker?: string;
  /** Markers for existing specimens that have none yet, from the 3rd specimen on (US-BES-03). */
  markers?: { specimenId: string; marker: string }[];
  locationId?: string;
  /** Own light zone chosen from the own zones (US-LIC-02); omitted = derived. */
  lightZoneId?: string;
  /** Only "cutting" is sent; without a value the specimen is a plant (US-BES-04). */
  status?: "cutting";
  /** Back-dated catch date `YYYY-MM-DD`; omitted means today's local date (FR-BES-04). */
  catchDate?: string;
}

/**
 * The further fields of the form as the operation takes them: a cutting, and a catch date only when the keeper changed the
 * field (FR-BES-04, #306). The long form and the group "Mehr Angaben" of step 2 send them alike (F-0194).
 */
export function furtherInputOf(
  f: Pick<CreateFields, "cutting" | "catchDate">,
  catchDateChanged: boolean,
): Pick<CreateInput, "status" | "catchDate"> {
  return {
    ...(catchDateChanged && f.catchDate ? { catchDate: f.catchDate } : {}),
    ...(f.cutting ? { status: "cutting" as const } : {}),
  };
}

/**
 * What the checked form sends (US-BES-03): empty fields stay out (unknown, P-08), an unchanged catch date sends
 * nothing, so the server uses the keeper's local today. "Unchanged" is the state of the field, not a comparison with
 * today: a form left open past local midnight still holds yesterday's preset, which must not become a back-dated
 * catch date (FR-BES-04, #306).
 */
export function toCreateInput(
  f: CreateFields,
  missing: readonly { id: string }[],
  catchDateChanged: boolean,
): CreateInput {
  const marker = f.marker.trim();
  const markers = missing.map((s) => ({
    specimenId: s.id,
    marker: (f.answers[s.id] ?? "").trim(),
  }));
  return {
    ...(marker ? { marker } : {}),
    ...(markers.length > 0 ? { markers } : {}),
    ...(f.locationId ? { locationId: f.locationId } : {}),
    ...(f.lightZoneId ? { lightZoneId: f.lightZoneId } : {}),
    ...furtherInputOf(f, catchDateChanged),
  };
}
