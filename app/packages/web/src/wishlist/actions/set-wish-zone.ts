import type { WishSetZoneResult } from "@pflanzendex/core";
import { createWrite, type Response, type WriteOptions } from "../../shared/data";

/**
 * Changes the target light zone of an open wish (US-WUN-01); `null` clears it, and the wish does not count until it has a zone
 * 2 to 4 again (P-08). The answer says what happened and what comes next; the server refuses a wish that is not open, a
 * zone of the account that does not exist, and a missing `targetZoneId` (P-03). It sits beside the hook that sends it
 * because `wishlist-api.ts` is at its size limit.
 */
export async function setWishZone(
  api: string,
  token: string,
  target: { wishId: string; targetZoneId: string | null },
  options: WriteOptions,
): Promise<Response<WishSetZoneResult>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/wishes/${encodeURIComponent(target.wishId)}/zone`,
    { targetZoneId: target.targetZoneId },
  );
  return r.ok ? { ok: true, value: r.value as WishSetZoneResult } : r;
}
