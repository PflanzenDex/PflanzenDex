import type { HistoryEntry, SwapAction, SwapOverview } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../shared/data";
import type { RequestInput } from "./exchange-api";

type FetchFn = typeof fetch;

/** The request of "Anfragen" and of the request page: one cached copy for both (US-QS-32). */
export const SWAPS_KEY = ["swap", "swaps"] as const;

/**
 * Loads my side of every swap (US-SOZ-10); a swap behind an ended friendship is already canceled by the server. The
 * account's time zone goes along: the giver's side then carries `counterChangedOn`, the local date of a change of the
 * counter-offer (NFR-08, issue 2999).
 */
export function loadSwaps(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<SwapOverview>> {
  const zone = encodeURIComponent(currentTimeZone());
  return call<SwapOverview>(fetchFn, `${api}/swaps?timeZone=${zone}`, token);
}

export interface AnswerInput {
  action: SwapAction;
  reason?: string;
  proposal?: string;
}

/** Answers or changes a swap (US-SOZ-10); the repeat-guard key is the caller's (`options.key`, US-QS-03). */
export async function answerSwap(
  access: { api: string; token: string },
  swapId: string,
  input: AnswerInput,
  options: WriteOptions,
): Promise<Response<{ status: string }>> {
  const r = await createWrite(access.api, access.token, options)(
    "POST",
    `/swaps/${encodeURIComponent(swapId)}/answer`,
    input,
  );
  return r.ok ? { ok: true, value: r.value as { status: string } } : r;
}

/**
 * Changes the counter-offer of my open request (US-SOZ-10, issue 2999): the whole counter-offer each time, a missing part
 * means none. `changed` is false when it equals the stored one. The repeat-guard key is the caller's (`options.key`).
 */
export async function changeCounter(
  access: { api: string; token: string },
  swapId: string,
  input: RequestInput,
  options: WriteOptions,
): Promise<Response<{ swapId: string; changed: boolean }>> {
  const r = await createWrite(access.api, access.token, options)(
    "POST",
    `/swaps/${encodeURIComponent(swapId)}/counter`,
    input,
  );
  return r.ok ? { ok: true, value: r.value as { swapId: string; changed: boolean } } : r;
}

/** Confirms the handover (US-SOZ-11) with the keeper's time zone for the local date; `marker` only for the recipient. */
export async function confirmHandover(
  access: { api: string; token: string },
  swapId: string,
  marker: string | null,
  options: WriteOptions,
): Promise<Response<{ status: "waiting" | "handed_over" }>> {
  const r = await createWrite(access.api, access.token, { ...options, day: true })(
    "POST",
    `/swaps/${encodeURIComponent(swapId)}/handover`,
    { timeZone: currentTimeZone(), ...(marker ? { marker } : {}) },
  );
  return r.ok ? { ok: true, value: r.value as { status: "waiting" | "handed_over" } } : r;
}

/** Loads the swap history (US-SOZ-13): finished swaps, newest first. */
export function loadHistory(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<{ entries: readonly HistoryEntry[] }>> {
  return call<{ entries: readonly HistoryEntry[] }>(fetchFn, `${api}/swaps/history`, token);
}
