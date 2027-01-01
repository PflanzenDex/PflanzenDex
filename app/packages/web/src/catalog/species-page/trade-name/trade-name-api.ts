import type { Correction } from "@pflanzendex/core";
import { call, createWrite, type Response, type WriteOptions } from "../../../shared/data";

/** What the keeper enters: the name and where it is known from (US-VAR-01). */
export type TradeNameInput = { value: string; reason: string };

/** Every proposal of the keeper (US-BES-16): the server has no filter, the page picks the trade names of its entry. */
export const loadOwnCorrections = (
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response<readonly Correction[]>> =>
  call<readonly Correction[]>(fetchFn, `${api}/catalog/corrections/mine`, token);

/** Proposes a trade name for the entry; the server validates and stores it as an open correction (US-VAR-01, P-03). */
export async function proposeTradeName(
  api: string,
  token: string,
  input: TradeNameInput & { speciesId: string },
  options: WriteOptions,
): Promise<Response<Correction>> {
  const r = await createWrite(api, token, options)("POST", "/catalog/corrections", {
    ...input,
    field: "tradeName",
  });
  return r.ok ? { ok: true, value: r.value as Correction } : r;
}
