import type { ZoneStock } from "@pflanzendex/core";
import { readStored } from "@/shared/platform/browser/storage";

/** The zone of the last wish is kept on the device: the next form starts with it (F-0171). "" is "unbekannt". */
export const ZONE_KEY = "pflanzendex.wish.zone";

/**
 * The zone the form starts with (F-0171): the one of the shortage (`named`, Q-110), else the one of the last wish, else the
 * emptiest zone for the first wish (the first of equals, in the order of the zones). A zone that is gone is never offered
 * (P-08).
 */
export function startZoneOf(zones: readonly ZoneStock[], named?: string): string {
  const known = (id: string) => zones.some((z) => z.zoneId === id);
  if (named && known(named)) return named;
  const last = readStored(ZONE_KEY);
  if (last === "" || (last !== undefined && known(last))) return last;
  const emptiest = zones.reduce<ZoneStock | null>(
    (best, z) => (best === null || z.count < best.count ? z : best),
    null,
  );
  return emptiest?.zoneId ?? "";
}
