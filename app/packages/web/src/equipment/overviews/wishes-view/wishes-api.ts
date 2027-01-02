import {
  localToday,
  type EquipmentPrefill,
  type EquipmentWishBuyResult,
  type EquipmentWishList,
  type EquipmentWishRow,
} from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../../shared/data";

export type { EquipmentPrefill, EquipmentWishBuyResult, EquipmentWishList, EquipmentWishRow };

/** The fields of a new equipment wish; empty ones stay out (unknown, P-08). */
export interface EquipmentWishInput {
  equipmentType: string;
  name: string;
  productId?: string;
  priceEur?: number;
  /** A substrate wish names its component, so "Gekauft" refills the right stock (US-SUB-01). */
  componentId?: string;
}

/** Loads the equipment wishes by status (US-EQU-08); private to the account (P-05). */
export function loadEquipmentWishes(
  api: string,
  token: string,
  fetchFn: typeof fetch = fetch,
): Promise<Response<EquipmentWishList>> {
  return call<EquipmentWishList>(fetchFn, `${api}/equipment/wishes`, token);
}

/** Records a wish of type equipment (US-EQU-08) through the validating operation. */
export async function createEquipmentWish(
  api: string,
  token: string,
  input: EquipmentWishInput,
  options: WriteOptions,
): Promise<Response<EquipmentWishRow>> {
  const r = await createWrite(api, token, options)("POST", "/equipment/wishes", input);
  return r.ok ? { ok: true, value: (r.value as { wish: EquipmentWishRow }).wish } : r;
}

/**
 * Marks the wish bought once the device is saved (US-EQU-08): idempotent, the answer says whether it changed. The request names
 * the purchase date `on`, the local calendar date of the keeper (NFR-08, never the UTC date); a repeated call keeps the first
 * date. The prefill of the answer is the AI interface's; the app builds its own from the wish row (`equipmentPrefillOf`).
 */
export async function buyEquipmentWish(
  api: string,
  token: string,
  wishId: string,
  options: WriteOptions,
): Promise<Response<EquipmentWishBuyResult>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/equipment/wishes/${encodeURIComponent(wishId)}/buy`,
    { on: localToday(new Date(), currentTimeZone()) },
  );
  return r.ok ? { ok: true, value: r.value as EquipmentWishBuyResult } : r;
}

/** Discards an open equipment wish; it stays readable (P-10). */
export async function discardEquipmentWish(
  api: string,
  token: string,
  wishId: string,
  options: WriteOptions,
): Promise<Response<EquipmentWishRow>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/equipment/wishes/${encodeURIComponent(wishId)}/discard`,
    {},
  );
  return r.ok ? { ok: true, value: (r.value as { wish: EquipmentWishRow }).wish } : r;
}
