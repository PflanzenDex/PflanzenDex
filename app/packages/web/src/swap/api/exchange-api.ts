import { SPECIMEN_STATUS_ARCHIVED, type ExchangeOffer, type OfferType } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../shared/data";
import type { OwnSpecimenRow } from "./offers-api";

type FetchFn = typeof fetch;

export interface ExchangeFilters {
  readonly type: OfferType | "";
  readonly lack: boolean;
}

/** The filter of the list and the page of one offer of a friend share this unfiltered key family (US-QS-32). */
export const friendOffersKey = (filters: ExchangeFilters) =>
  ["swap", "friend-offers", filters.type, filters.lack] as const;
export const NO_FILTERS: ExchangeFilters = { type: "", lack: false };

/** One of my own specimens that can be a counter-offer: active and shared with friends (US-SOZ-09, US-SOZ-10). */
export type CounterChoice = Pick<OwnSpecimenRow, "id" | "name">;

/** What the list of friends' offers shows: the offers and my own shared specimens for a counter-offer (US-SOZ-09). */
export interface FriendOffersData {
  readonly offers: readonly ExchangeOffer[];
  /** My active specimens that I share with friends: only these can be a counter-offer. */
  readonly counterChoices: readonly CounterChoice[];
}

/** The request of the counter-offer choice of an open request (US-SOZ-10): read when the keeper opens it, never kept. */
export const COUNTER_CHOICES_KEY = ["swap", "counter-choices"] as const;

/** Loads my active specimens that I share with friends: the only ones that can be a counter-offer; the first refusal wins (P-10). */
export async function loadCounterChoices(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly CounterChoice[]>> {
  const [specimens, shared] = await Promise.all([
    call<{ specimens: readonly OwnSpecimenRow[] }>(fetchFn, `${api}/specimens`, token),
    call<{ shared: readonly { specimenId: string }[] }>(fetchFn, `${api}/sharing`, token),
  ]);
  if (!specimens.ok) return specimens;
  if (!shared.ok) return shared;
  const ids = new Set(shared.value.shared.map((s) => s.specimenId));
  return {
    ok: true,
    value: specimens.value.specimens.filter(
      (s) => s.status !== SPECIMEN_STATUS_ARCHIVED && ids.has(s.id),
    ),
  };
}

/** Loads the open offers of friends (filtered) and my shared specimens; the first refusal wins (P-10). */
export async function loadFriendOffers(
  api: string,
  token: string,
  filters: ExchangeFilters,
  fetchFn: FetchFn = fetch,
): Promise<Response<FriendOffersData>> {
  const query = new URLSearchParams({ timeZone: currentTimeZone() });
  if (filters.type) query.set("type", filters.type);
  if (filters.lack) query.set("lack", "true");
  const [offers, choices] = await Promise.all([
    call<{ offers: readonly ExchangeOffer[] }>(fetchFn, `${api}/exchange/offers?${query}`, token),
    loadCounterChoices(api, token, fetchFn),
  ]);
  if (!offers.ok) return offers;
  if (!choices.ok) return choices;
  return { ok: true, value: { offers: offers.value.offers, counterChoices: choices.value } };
}

export interface RequestInput {
  counterSpecimenId?: string;
  counterText?: string;
}

/** Requests an offer of a friend (US-SOZ-09); the repeat-guard key is the caller's (`options.key`, US-QS-03). */
export async function requestOffer(
  access: { api: string; token: string },
  offerId: string,
  input: RequestInput,
  options: WriteOptions,
): Promise<Response<{ swapId: string }>> {
  const r = await createWrite(access.api, access.token, options)(
    "POST",
    `/offers/${encodeURIComponent(offerId)}/request`,
    input,
  );
  return r.ok ? { ok: true, value: r.value as { swapId: string } } : r;
}
