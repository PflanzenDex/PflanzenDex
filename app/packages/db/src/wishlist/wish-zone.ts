import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS, moveWish, type WishChange } from "./wish-row.ts";

const FOREIGN_KEY = "23503";

/**
 * Sets the target zone of an open wish, or clears it with `null` (US-WUN-01), in one statement that only touches an open
 * plant wish with another zone, so two calls cannot both change it; every other field stays (P-10). The composite
 * foreign key `wish_target_zone` (account_id, target_zone_id) keeps the zone inside the account: an unknown zone, or the
 * zone of another account, is `zone_unknown` (P-04). A wish that has the zone already is returned unchanged; a bought or
 * discarded wish is `not_open`; a wish the row rules hide (another account) is `not_found`.
 */
export async function setWishZone(
  pool: Pool,
  userId: string,
  wishId: string,
  zoneId: string | null,
): Promise<WishChange | "not_found" | "not_open" | "zone_unknown"> {
  try {
    return await withAccount(pool, userId, (c) =>
      moveWish<"not_open">(
        c,
        `update wish set target_zone_id = $2::uuid where id = $1 and type = 'plant' and status = 'wishlist' and target_zone_id is distinct from $2::uuid returning ${COLUMNS}`,
        [wishId, zoneId],
        (wish) => (wish.status === "wishlist" ? { wish, changed: false } : "not_open"),
      ),
    );
  } catch (e) {
    const f = e as { code?: string; constraint?: string };
    if (f.code === FOREIGN_KEY && f.constraint === "wish_target_zone") return "zone_unknown";
    throw e;
  }
}
