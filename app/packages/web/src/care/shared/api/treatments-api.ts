import type { DoneListRow, TreatmentListRow, TreatmentRow } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../../shared/data";

type FetchFn = typeof fetch;

/**
 * What the form needs of a specimen: the names a row titles it by (SG-TYPE-08) and where it stands, for the location
 * filter (US-BEH-01). Archived ones are not listed by the API (FR-BEH-04). `location` is `null` when the place is unknown
 * (P-08). The plant page hands over only `id` and `name`.
 */
export interface TreatableSpecimen {
  id: string;
  name: string;
  location?: string | null;
  marker?: string | null;
  speciesName?: string | null;
  speciesLatinName?: string | null;
  speciesGermanName?: string | null;
}

/** The active specimens of the account, also cuttings, with their location name (FR-BEH-04, US-BEH-01). */
export async function loadTreatableSpecimens(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly TreatableSpecimen[]>> {
  const r = await call<{ specimens: TreatableSpecimen[] }>(
    fetchFn,
    `${api}/specimens/treatable`,
    token,
  );
  return r.ok
    ? {
        ok: true,
        value: r.value.specimens.map((s) => ({
          id: s.id,
          name: s.name,
          location: s.location ?? null,
          marker: s.marker ?? null,
          speciesName: s.speciesName ?? null,
          speciesLatinName: s.speciesLatinName ?? null,
          speciesGermanName: s.speciesGermanName ?? null,
        })),
      }
    : r;
}

export interface TreatmentInput {
  specimenIds: readonly string[];
  reason: string;
  agent?: string;
  /** Local calendar date `YYYY-MM-DD` of the first (or only) date. */
  date: string;
  /** Only for "Kur planen": N dates at T days (US-BEH-01). */
  course?: { count: number; intervalDays: number };
}

/**
 * Plans treatments (US-BEH-01). The repeat-guard key is the caller's (`options.key`, US-QS-03), so a double tap or a retry writes once.
 */
export async function planTreatments(
  api: string,
  token: string,
  input: TreatmentInput,
  options: WriteOptions,
): Promise<Response<readonly TreatmentRow[]>> {
  const { course, ...rest } = input;
  const r = await createWrite(api, token, options)("POST", "/treatments", {
    ...rest,
    ...(course ? { count: course.count, intervalDays: course.intervalDays } : {}),
  });
  return r.ok ? { ok: true, value: (r.value as { treatments: TreatmentRow[] }).treatments } : r;
}

/**
 * Ticks a treatment off (US-BEH-03). The treatment is addressed by its ID, the done date is the device's local date
 * (NFR-08). The repeat-guard key is the caller's (`options.key`, US-QS-03); a second tap on another device changes nothing.
 */
export async function completeTreatment(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<{ treatment: TreatmentRow; changed: boolean }>> {
  const timeZone = currentTimeZone();
  const r = await createWrite(api, token, { ...options, day: true })(
    "POST",
    `/treatments/${encodeURIComponent(id)}/complete`,
    {
      timeZone,
    },
  );
  return r.ok ? { ok: true, value: r.value as { treatment: TreatmentRow; changed: boolean } } : r;
}

/** The done treatments of one specimen, latest first (history, US-BEH-03). */
export async function loadTreatmentHistory(
  api: string,
  token: string,
  specimenId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly TreatmentRow[]>> {
  const r = await call<{ treatments: TreatmentRow[] }>(
    fetchFn,
    `${api}/treatments/history?specimenId=${encodeURIComponent(specimenId)}`,
    token,
  );
  return r.ok ? { ok: true, value: r.value.treatments } : r;
}

/** The done treatments of every plant of the account with the plant's name, latest first (US-BEH-03, US-QS-18). */
export async function loadDoneTreatments(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly DoneListRow[]>> {
  const r = await call<{ treatments: DoneListRow[] }>(fetchFn, `${api}/treatments/done`, token);
  return r.ok ? { ok: true, value: r.value.treatments } : r;
}

/** The open treatments of the account, earliest first, with status for the device's local "today" (US-BEH-02, NFR-08). */
export async function loadOpenTreatments(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly TreatmentListRow[]>> {
  const timeZone = encodeURIComponent(currentTimeZone());
  const r = await call<{ treatments: TreatmentListRow[] }>(
    fetchFn,
    `${api}/treatments?timeZone=${timeZone}`,
    token,
  );
  return r.ok ? { ok: true, value: r.value.treatments } : r;
}

/**
 * Moves one open date (US-BEH-01): only this treatment, the other dates of a course stay. A past day is allowed, as when
 * planning. The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function rescheduleTreatment(
  api: string,
  token: string,
  to: { id: string; date: string },
  options: WriteOptions,
): Promise<Response<TreatmentRow>> {
  const r = await createWrite(api, token, options)(
    "PUT",
    `/treatments/${encodeURIComponent(to.id)}/date`,
    { date: to.date },
  );
  return r.ok ? { ok: true, value: (r.value as { treatment: TreatmentRow }).treatment } : r;
}

/** Deletes one open date (US-BEH-01). There is no undo on the server: the caller holds the request back (US-QS-32). */
export async function deleteTreatment(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<{ treatmentId: string }>> {
  const r = await createWrite(
    api,
    token,
    options,
  )("DELETE", `/treatments/${encodeURIComponent(id)}`);
  return r.ok ? { ok: true, value: r.value as { treatmentId: string } } : r;
}

/**
 * The undo of "Erledigt" (US-QS-32): opens the treatment again when it was ticked off today in the device's time zone
 * (NFR-08); a tick-off of another day is refused by its code. The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function reopenTreatment(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<TreatmentRow>> {
  const r = await createWrite(api, token, { ...options, day: true })(
    "POST",
    `/treatments/${encodeURIComponent(id)}/reopen`,
    { timeZone: currentTimeZone() },
  );
  return r.ok ? { ok: true, value: (r.value as { treatment: TreatmentRow }).treatment } : r;
}
