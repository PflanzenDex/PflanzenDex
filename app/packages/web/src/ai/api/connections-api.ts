import type { AiConnection, AiRights, DecisionPreview } from "@pflanzendex/core";
import {
  call,
  createWrite,
  newRepeatKey,
  type Response,
  type WriteOptions,
} from "../../shared/data";

type FetchFn = typeof fetch;

/** The connected AI clients of the own account, newest first, revoked ones included (US-KI-07). */
export async function loadConnections(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly AiConnection[]>> {
  const r = await call<{ connections: readonly AiConnection[] }>(
    fetchFn,
    `${api}/ai/connections`,
    token,
  );
  return r.ok ? { ok: true, value: r.value.connections } : r;
}

export const setRights = (
  api: string,
  token: string,
  target: { id: string; rights: AiRights },
  options: WriteOptions,
) =>
  createWrite(api, token, options)("PUT", `/ai/connections/${target.id}/rights`, {
    rights: target.rights,
  });

export const revokeConnection = (api: string, token: string, id: string, options: WriteOptions) =>
  createWrite(api, token, options)("POST", `/ai/connections/${id}/revoke`);

export const allowAgain = (api: string, token: string, id: string, options: WriteOptions) =>
  createWrite(api, token, options)("POST", `/ai/connections/${id}/allow-again`);

export interface AiDraftRow {
  readonly id: string;
  readonly clientName: string;
  readonly type: string;
  readonly content: unknown;
  readonly source: string;
  readonly status: "open" | "adopted" | "discarded" | "expired";
  readonly createdAt: string;
  /** Of a drafted new plant: the name of its species; `null` = unknown (P-08). */
  readonly speciesName?: string | null;
  /** With `speciesName`: the scientific name, set in italics where the name is it (SG-TYPE-06). */
  readonly speciesLatinName?: string | null;
  /** Of a draft that changes a plant: its current name (a watering: the first one's); `null` = unknown (P-08). */
  readonly plantName?: string | null;
  /** Of a draft that changes a location or light zone: its current name; `null` = unknown (P-08). */
  readonly placeName?: string | null;
  /** Of a draft that gives a light zone: the name of that zone; `null` = unknown (P-08). */
  readonly lightZoneName?: string | null;
  /** Of a draft that gives a plant a location: its name; `null` = unknown (P-08). */
  readonly locationName?: string | null;
  /** Of a repot that names a pot: the pot's name; `null` = unknown (P-08). */
  readonly potName?: string | null;
  /** Of a drafted tick-off: the treatment as it stands in the account; `null` = unknown (P-08). */
  readonly treatment?: {
    readonly reason: string;
    readonly agent: string | null;
    readonly dueAt: string;
    /** Set when the treatment is ticked off already: adopting keeps this day. */
    readonly doneAt: string | null;
  } | null;
  /** Of an open care phase move: where each plant of `plantNames` goes; `null` = unknown (P-08). */
  readonly targetNames?: readonly (string | null)[];
  /** Of a photo assessment: the measurement it judges; `null` = unknown (P-08). */
  readonly measurement?: { readonly date: string; readonly value: number } | null;
  /** Of an open new plant without a location: the name of the one adopting gives it; `null` = it stays unknown (P-08). */
  readonly addedLocationName?: string | null;
  /** Of an open Discover draft: what adopting it writes today (issue 3450). */
  readonly decisionPreview?: DecisionPreview;
  /** Every watered, treated or moved plant once, or the existing plants a new one gives a marker, in the order of the content. */
  readonly plantNames?: readonly (string | null)[];
}

/** The drafts of the own account, newest first, also adopted, discarded and expired ones (US-KI-09). */
export async function loadDrafts(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly AiDraftRow[]>> {
  const r = await call<{ drafts: readonly AiDraftRow[] }>(fetchFn, `${api}/ai/drafts`, token);
  return r.ok ? { ok: true, value: r.value.drafts } : r;
}

export const adoptDraft = (api: string, token: string, id: string, options: WriteOptions) =>
  createWrite(api, token, options)("POST", `/ai/drafts/${id}/adopt`);

export const discardDraft = (api: string, token: string, id: string, options: WriteOptions) =>
  createWrite(api, token, options)("POST", `/ai/drafts/${id}/discard`);

export type AiTaskType = "species_profile" | "wish_candidates" | "photo_assessment";

export interface AiTaskRow {
  readonly id: string;
  readonly type: AiTaskType;
  readonly title: string;
  readonly reference: string;
  readonly label: string;
  readonly status: "open" | "in_progress" | "done" | "declined" | "expired";
  readonly clientName: string | null;
  readonly createdAt: string;
  /** The ready-made prompt for open and in-progress tasks (US-KI-08), else `null`. */
  readonly prompt: string | null;
}

/** The tasks to the AI client with the status and whether a client is connected (US-KI-08). */
export async function loadTasks(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<{ clientConnected: boolean; tasks: readonly AiTaskRow[] }>> {
  return call(fetchFn, `${api}/ai/tasks`, token);
}

export const createTask = (
  api: string,
  token: string,
  target: { type: AiTaskType; reference: string },
  options: WriteOptions,
) => createWrite(api, token, options)("POST", "/ai/tasks", target);

/**
 * The ready-made prompt of a task before it is created. It changes nothing, so each send gets a key of its own unless the
 * caller passes one (US-QS-03): a changed reference is never refused as a repeat of the last preview.
 */
export const previewTask = (
  api: string,
  token: string,
  target: { type: AiTaskType; reference: string },
  options: WriteOptions = { key: newRepeatKey() },
) =>
  call<{ prompt: string }>(options.fetchFn ?? fetch, `${api}/ai/tasks/preview`, token, {
    method: "POST",
    body: target,
    key: options.key,
  });

export const cancelTask = (api: string, token: string, id: string, options: WriteOptions) =>
  createWrite(api, token, options)("POST", `/ai/tasks/${id}/cancel`);

export interface AiLogEntry {
  readonly id: string;
  readonly clientName: string;
  readonly operation: string;
  readonly effect: string;
  readonly createdAt: string;
}

/** What the connected AI clients did, newest first (US-KI-10). */
export async function loadLog(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly AiLogEntry[]>> {
  const r = await call<{ log: readonly AiLogEntry[] }>(fetchFn, `${api}/ai/log`, token);
  return r.ok ? { ok: true, value: r.value.log } : r;
}
