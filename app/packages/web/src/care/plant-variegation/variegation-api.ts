import type { VariegationEventRow, VariegationEventType, VariegationView } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../shared/data";
import { postImage, type UploadAccess } from "../shared/api/photo-upload";

type FetchFn = typeof fetch;

/** The fields of an event as the keeper states them (US-VAR-07); the date is `YYYY-MM-DD`. */
export interface EventInput {
  type: VariegationEventType;
  date: string;
  note: string | null;
}

export interface EventAccess {
  api: string;
  token: string;
  fetchFn?: FetchFn;
}

const eventsPath = (specimenId: string) =>
  `/specimens/${encodeURIComponent(specimenId)}/variegation-events`;

const eventPath = (specimenId: string, eventId: string) =>
  `${eventsPath(specimenId)}/${encodeURIComponent(eventId)}`;

/** The history of one plant: whether it takes events, whether the function is off, and the events, newest first. */
export function loadVariegation(
  api: string,
  token: string,
  specimenId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<VariegationView>> {
  return call<VariegationView>(fetchFn, `${api}${eventsPath(specimenId)}`, token);
}

async function write<T>(
  access: EventAccess,
  options: WriteOptions,
  method: "POST" | "PUT" | "DELETE",
  request: { path: string; body: unknown },
): Promise<Response<T>> {
  const send = createWrite(access.api, access.token, { ...options, fetchFn: access.fetchFn });
  const r = await send(method, request.path, request.body);
  return r.ok ? { ok: true, value: r.value as T } : r;
}

/** Logs an event (US-VAR-07); the photo follows with `uploadEventPhoto`. */
export function recordEvent(
  access: EventAccess,
  specimenId: string,
  input: EventInput,
  options: WriteOptions,
): Promise<Response<VariegationEventRow>> {
  const { note, ...rest } = input;
  return write(access, options, "POST", {
    path: eventsPath(specimenId),
    body: { ...rest, ...(note ? { note } : {}), timeZone: currentTimeZone() },
  });
}

/** Corrects an event with the keeper's confirmation: the screen asks before it calls this (US-VAR-07, P-10). */
export function correctEvent(
  access: EventAccess,
  target: { specimenId: string; eventId: string },
  input: EventInput & { removePhoto: boolean },
  options: WriteOptions,
): Promise<Response<VariegationEventRow>> {
  return write(access, options, "PUT", {
    path: eventPath(target.specimenId, target.eventId),
    body: { ...input, confirmed: true, timeZone: currentTimeZone() },
  });
}

/** Removes an event and its photo with the keeper's confirmation (US-VAR-07, P-10). */
export function removeEvent(
  access: EventAccess,
  target: { specimenId: string; eventId: string },
  options: WriteOptions,
): Promise<Response<{ id: string }>> {
  return write(access, options, "DELETE", {
    path: eventPath(target.specimenId, target.eventId),
    body: { confirmed: true },
  });
}

/** Sends the raw image of an event; `replace` takes the place of its photo (US-WAC-06, US-VAR-07). */
export function uploadEventPhoto(
  access: UploadAccess,
  target: { specimenId: string; eventId: string; replace: boolean },
  file: File,
  key: string,
): Promise<Response<unknown>> {
  const query = target.replace ? "?replace=true" : "";
  return postImage(
    access,
    {
      path: `${eventPath(target.specimenId, target.eventId)}/photo${query}`,
      forget: eventPath(target.specimenId, target.eventId),
    },
    file,
    key,
  );
}
