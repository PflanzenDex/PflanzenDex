import { readStored, writeStored } from "@/shared/platform/browser/storage";
import type { LightZone } from "../../shared/light-api/light-api";

/** The zone of the last saved location is kept on the device, like the zone of the last wish (F-0171). */
export const LAST_ZONE_KEY = "pflanzendex.location.zone";

/**
 * The zone a new location starts in (issue 1953, issue 1917): the zone of the last location the keeper saved, as long as
 * it exists; else the first zone for adult plants. The first zone of the account is the cutting light, which no adult
 * plant stands in (US-LIC-01), so the choice starts at the second; an account with fewer zones starts with none, which
 * says what it costs. "Keine Lichtzone" is never kept: a start with none would hide the cost (P-08).
 */
export function startZone(zones: readonly LightZone[]): string {
  const last = readStored(LAST_ZONE_KEY);
  if (last !== undefined && zones.some((z) => z.id === last)) return last;
  return [...zones].sort((a, b) => a.sortOrder - b.sortOrder)[1]?.id ?? "";
}

/** Keeps the zone of a saved location as the start of the next one; a location without a zone keeps what was there. */
export function rememberZone(zoneId: string | null): void {
  if (zoneId) writeStored(LAST_ZONE_KEY, zoneId);
}
