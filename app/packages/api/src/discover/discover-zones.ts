import { candidatesFor, isTimeZone, ZONE_FILTER_MAX, ZONE_FILTER_MIN } from "@pflanzendex/core";
import type { Pool } from "pg";
import { discoverDependencies } from "./discover-deps";

/** Used while the account stores no time zone; as in the AI reads (`q.timeZone ?? "UTC"`). */
const FALLBACK_TIME_ZONE = "UTC";

/**
 * The zone numbers 2 to 4, in order, that hold at least one undecided catalog species of the account (US-WUN-02,
 * US-ENT-07): the Discover candidates, with the rule of `candidatesOf` (not caught, no wish of any status). No stock is
 * read: the candidates do not depend on it, and the time zone only dates the catches, so the stored one serves. Own data
 * only (P-04); the warning offers "Entdecken" just for a warned zone of this list (P-08).
 */
export async function discoverableZones(
  pool: Pool,
  userId: string,
  storedTimeZone: string | null | undefined,
): Promise<number[]> {
  const timeZone = isTimeZone(storedTimeZone) ? storedTimeZone : FALLBACK_TIME_ZONE;
  const { candidates } = await candidatesFor(discoverDependencies(pool).deps, userId, timeZone);
  const zones = new Set<number>();
  for (const { lightZone } of candidates) {
    if (lightZone !== null && lightZone >= ZONE_FILTER_MIN && lightZone <= ZONE_FILTER_MAX)
      zones.add(lightZone);
  }
  return [...zones].sort((a, b) => a - b);
}
