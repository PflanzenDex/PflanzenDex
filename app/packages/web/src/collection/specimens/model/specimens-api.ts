import type { Specimen } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  entityKey,
  type KeyScope,
  type Response,
  type WriteOptions,
} from "../../../shared/data";

type FetchFn = typeof fetch;

/**
 * Creates a specimen. The profile's time zone (US-ACC-02; the device's as fallback) determines "today" for caught_at (NFR-08). The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function createSpecimen(
  api: string,
  token: string,
  input: {
    speciesId: string;
    marker?: string;
    /** Markers for existing specimens that have none yet, from the 3rd specimen on (US-BES-03). */
    markers?: { specimenId: string; marker: string }[];
    locationId?: string;
    lightZoneId?: string;
    status?: "cutting";
    /** Back-dated catch date `YYYY-MM-DD` (FR-BES-04); without it the server uses today's local date. */
    catchDate?: string;
  },
  options: WriteOptions,
): Promise<Response<Specimen>> {
  const timeZone = currentTimeZone();
  const r = await createWrite(api, token, options)("POST", "/specimens", {
    ...input,
    timeZone,
  });
  return r.ok ? { ok: true, value: r.value as Specimen } : r;
}

/**
 * Repots a cutting (US-BES-04) or a plant (US-BES-19): the specimen becomes or stays a plant on the chosen local day
 * `date` (`YYYY-MM-DD`, not after today in the profile's time zone). Without a date the server records today. A `potId`
 * places the plant into that pot on the same day; without it the plant leaves its pot. The key is the caller's (`options.key`).
 */
export async function repotSpecimen(
  api: string,
  token: string,
  input: { id: string; date?: string; potId?: string },
  options: WriteOptions,
): Promise<Response<Specimen>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/repot`,
    {
      timeZone: currentTimeZone(),
      ...(input.date === undefined ? {} : { date: input.date }),
      ...(input.potId === undefined ? {} : { potId: input.potId }),
    },
  );
  return r.ok ? { ok: true, value: r.value as Specimen } : r;
}

/**
 * Sets the location of a specimen from the own locations (US-PHA-03, BES-08 "Standort fehlt"). The location is chosen
 * from a list, never typed. The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
/** The repeat-guard key of a locate write (US-QS-03): the plant, and the place it is set to. */
export const locateKey = (specimenId: string, locationId: string): KeyScope =>
  entityKey("specimen", specimenId, `locate:${locationId}`);

export async function setSpecimenLocation(
  api: string,
  token: string,
  input: { id: string; locationId: string },
  options: WriteOptions,
): Promise<Response<Specimen>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/location`,
    { locationId: input.locationId },
  );
  return r.ok ? { ok: true, value: r.value as Specimen } : r;
}

/** Gives a specimen a marker, changes it or empties it (`null`, US-BES-03). The repeat-guard key is the caller's (`options.key`). */
export async function markSpecimen(
  api: string,
  token: string,
  input: { id: string; marker: string | null },
  options: WriteOptions,
): Promise<Response<Specimen>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/marker`,
    { marker: input.marker },
  );
  return r.ok ? { ok: true, value: r.value as Specimen } : r;
}

/**
 * Corrects the catch date of a specimen (US-BES-11). The profile's time zone (US-ACC-02; the device's as fallback)
 * decides what "in the future" means (NFR-08). The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function correctCatchDate(
  api: string,
  token: string,
  input: { id: string; catchDate: string },
  options: WriteOptions,
): Promise<Response<Specimen>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/catch-date`,
    { catchDate: input.catchDate, timeZone: currentTimeZone() },
  );
  return r.ok ? { ok: true, value: r.value as Specimen } : r;
}

/**
 * Sets the own light zone of a specimen or, with `null`, clears it so the zone is derived again (US-LIC-02,
 * US-BES-04). The zone is chosen by ID; the repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function setLightZone(
  api: string,
  token: string,
  input: { id: string; lightZoneId: string | null },
  options: WriteOptions,
): Promise<Response<Specimen>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/light-zone`,
    { lightZoneId: input.lightZoneId },
  );
  return r.ok ? { ok: true, value: r.value as Specimen } : r;
}

/** The private notes of a specimen as the keeper's own detail answers them (US-BES-18). */
export type SpecimenNotes = { id: string; notes: string | null };

/**
 * Reads the private notes of one of the keeper's specimens from its own detail (`GET /specimens/:id`, US-BES-18); a
 * foreign or unknown specimen answers 404 (P-04).
 */
export async function loadSpecimenNotes(
  api: string,
  token: string,
  id: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<SpecimenNotes>> {
  return call<SpecimenNotes>(fetchFn, `${api}/specimens/${encodeURIComponent(id)}`, token);
}

/**
 * Sets the private notes of a specimen (US-BES-18, P-03); an empty text clears them. The text is sent as typed, the
 * server trims it and checks the length. The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function setSpecimenNotes(
  api: string,
  token: string,
  input: { id: string; notes: string },
  options: WriteOptions,
): Promise<Response<SpecimenNotes>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/notes`,
    { notes: input.notes },
  );
  return r.ok ? { ok: true, value: r.value as SpecimenNotes } : r;
}
