import type {
  StockDetails,
  StockEntry,
  SubstrateStockView,
  SupplyChange,
  SupplyLevel,
} from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  todayLocal,
  type Response,
  type WriteOptions,
} from "../../../shared/data";

export type { StockDetails, StockEntry, SubstrateStockView };

const BASE = "/equipment/substrate";
const path = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

/** The day of a write, in the keeper's zone (NFR-08); the server stores it as a local calendar date. */
const day = () => ({ timeZone: currentTimeZone(), date: todayLocal() });

/** Loads the components one can choose from and the own stock (US-SUB-01); private to the account (P-05). */
export function loadSubstrate(
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response<SubstrateStockView>> {
  return call<SubstrateStockView>(fetchFn, `${api}${BASE}`, token);
}

/** Puts a component into the stock; it starts as "available". */
export async function addToStock(
  api: string,
  token: string,
  componentId: string,
  options: WriteOptions,
): Promise<Response<StockEntry>> {
  const r = await createWrite(api, token, options)("POST", BASE, { componentId, ...day() });
  return r.ok ? { ok: true, value: (r.value as { entry: StockEntry }).entry } : r;
}

/** Sets how much of a component is left; the answer names the level from before, for the undo. */
export async function setStockSupply(
  api: string,
  token: string,
  target: { id: string; supply: SupplyLevel },
  options: WriteOptions,
): Promise<Response<SupplyChange>> {
  const r = await createWrite(api, token, options)("POST", `${path(target.id)}/supply`, {
    supply: target.supply,
    ...day(),
  });
  return r.ok ? { ok: true, value: r.value as SupplyChange } : r;
}

/** Replaces the details of a stock entry; one left out becomes unknown again (P-08). */
export async function updateStock(
  api: string,
  token: string,
  target: { id: string; details: StockDetails },
  options: WriteOptions,
): Promise<Response<StockEntry>> {
  const r = await createWrite(api, token, options)("PUT", path(target.id), target.details);
  return r.ok ? { ok: true, value: r.value as StockEntry } : r;
}

/** Takes a component out of the stock for good. */
export async function removeStock(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<unknown>> {
  return createWrite(api, token, options)("DELETE", path(id));
}
