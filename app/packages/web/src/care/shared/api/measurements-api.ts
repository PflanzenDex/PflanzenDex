import type { MeasurementView, MeasurementRow, Quality } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../../shared/data";

type FetchFn = typeof fetch;

export interface MeasurementInput {
  value: number;
  /** `YYYY-MM-DD`; the form always sends one. Without it the server takes today in the time zone of the request. */
  date?: string;
  quality: Quality;
  note?: string;
}

/** Loads the "Measure" view of a specimen. */
export function loadMeasurementView(
  api: string,
  token: string,
  specimenId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<MeasurementView>> {
  return call<MeasurementView>(
    fetchFn,
    `${api}/specimens/${encodeURIComponent(specimenId)}/measurements`,
    token,
  );
}

/** Where to and as whom: address of the API, token and (for tests) the fetch function. */
export interface Access {
  api: string;
  token: string;
  fetchFn?: FetchFn;
}

/**
 * Records a measurement. The profile's time zone (US-ACC-02; the device's as fallback) determines "today" (NFR-08). The repeat-guard key is the caller's (`options.key`, US-QS-03): sending the same call again after a lost answer repeats it under that key.
 */
export async function recordMeasurement(
  access: Access,
  specimenId: string,
  input: MeasurementInput,
  options: WriteOptions,
): Promise<Response<MeasurementRow>> {
  const timeZone = currentTimeZone();
  const r = await createWrite(access.api, access.token, { ...options, fetchFn: access.fetchFn })(
    "POST",
    `/specimens/${encodeURIComponent(specimenId)}/measurements`,
    { ...input, timeZone },
  );
  return r.ok ? { ok: true, value: r.value as MeasurementRow } : r;
}

/** The two values a keeper corrects of a saved measurement (US-WAC-08): quality, note and photo stay as they are. */
export interface MeasurementCorrection {
  value: number;
  /** `YYYY-MM-DD`, not after today in the keeper's time zone. */
  date: string;
}

/** One saved measurement of one plant: what the write routes of US-WAC-08 address. */
export interface MeasurementRef {
  specimenId: string;
  id: string;
}

const measurementPath = (ref: MeasurementRef): string =>
  `/specimens/${encodeURIComponent(ref.specimenId)}/measurements/${encodeURIComponent(ref.id)}`;

/**
 * Corrects the value and the date of a saved measurement (US-WAC-08, `measurement.correct`). The profile's time zone decides
 * what "in the future" means (NFR-08). The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function correctMeasurement(
  access: Access,
  ref: MeasurementRef,
  input: MeasurementCorrection,
  options: WriteOptions,
): Promise<Response<MeasurementRow>> {
  const r = await createWrite(access.api, access.token, { ...options, fetchFn: access.fetchFn })(
    "PUT",
    measurementPath(ref),
    { ...input, timeZone: currentTimeZone() },
  );
  return r.ok ? { ok: true, value: r.value as MeasurementRow } : r;
}

/**
 * Deletes a measurement at once (US-WAC-08, `measurement.delete`, SG-SHEET-06). The answer is the snapshot of the removed row:
 * the caller keeps it for the undo and sends it to `restoreMeasurement`.
 */
export async function deleteMeasurement(
  access: Access,
  ref: MeasurementRef,
  options: WriteOptions,
): Promise<Response<MeasurementRow>> {
  const r = await createWrite(access.api, access.token, { ...options, fetchFn: access.fetchFn })(
    "DELETE",
    measurementPath(ref),
  );
  return r.ok ? { ok: true, value: r.value as MeasurementRow } : r;
}

/** Takes a deleted measurement back with its id and values, its photo included (US-WAC-08, `measurement.restore`). */
export async function restoreMeasurement(
  access: Access,
  snapshot: MeasurementRow,
  options: WriteOptions,
): Promise<Response<MeasurementRow>> {
  const r = await createWrite(access.api, access.token, { ...options, fetchFn: access.fetchFn })(
    "POST",
    `/specimens/${encodeURIComponent(snapshot.specimenId)}/measurements/restore`,
    { ...snapshot, timeZone: currentTimeZone() },
  );
  return r.ok ? { ok: true, value: r.value as MeasurementRow } : r;
}
