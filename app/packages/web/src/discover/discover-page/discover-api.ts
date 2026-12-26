import type { DecideResult, SuggestionPage, UndoDecisionResult } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../shared/data";
import type { Verdict } from "../stack/stack-types";

/** What one read of the stream asks for: the cards in hand, how many new ones, and one light zone (US-ENT-07). */
export interface StackQuery {
  readonly hold: readonly string[];
  readonly limit: number;
  readonly zone?: number | undefined;
}

/**
 * One page of the day's stream of suggestions (US-ENT-12): new cards besides those in `hold`, derived on every request,
 * in the time zone of the profile (NFR-08).
 */
export function loadStack(
  api: string,
  token: string,
  query: StackQuery,
  fetchFn: typeof fetch = fetch,
): Promise<Response<SuggestionPage>> {
  const params = new URLSearchParams({
    timeZone: currentTimeZone(),
    limit: String(query.limit),
  });
  for (const species of query.hold) params.append("hold", species);
  if (query.zone !== undefined) params.set("zone", String(query.zone));
  return call<SuggestionPage>(fetchFn, `${api}/discover/suggestions?${params.toString()}`, token);
}

/**
 * The decision on a card (US-ENT-04, US-ENT-12): "Wünschen" and "Kein Interesse" are written as a wish that the server
 * derives from the species itself, "Später" as a postponement of the species.
 */
export async function decideSuggestion(
  api: string,
  token: string,
  choice: { species: string; decision: Verdict },
  options: WriteOptions,
): Promise<Response<DecideResult>> {
  const r = await createWrite(api, token, options)("POST", "/discover/decisions", {
    ...choice,
    timeZone: currentTimeZone(),
  });
  return r.ok ? { ok: true, value: r.value as DecideResult } : r;
}

/** "Rückgängig" on a card (US-ENT-04): the server takes back the account's last Yes or No, and only that one. */
export async function undoSuggestionDecision(
  api: string,
  token: string,
  species: string,
  options: WriteOptions,
): Promise<Response<UndoDecisionResult>> {
  const r = await createWrite(api, token, options)("POST", "/discover/decisions/undo", { species });
  return r.ok ? { ok: true, value: r.value as UndoDecisionResult } : r;
}
