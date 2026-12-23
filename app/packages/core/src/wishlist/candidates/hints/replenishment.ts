// Warning before the candidate list runs empty (US-WUN-02): derived on every request from the open wishes and the
// zones 2 to 4, never stored (P-01). Wishes without a zone 2 to 4 count towards no zone (FR-WUN-03).
import type { Replenishment, ZoneStock } from "../types";
import type { WishRow } from "../../types";
import { FIRST_ADULT_ZONE, zoneLabel, zoneNameAfterZone } from "../../../light";

/**
 * Default of open candidates every zone 2 to 4 should have at least. Assumption, decided by the PO: 2. The account can
 * change it (`REPLENISH_BUFFER_LIMITS` in `account`, US-WUN-02); the function takes the value as a parameter.
 */
export const REPLENISH_BUFFER = 2;

/** The count and its word stay on one line: a no-break space between them (US-QS-32, SG-TYPE-07). */
const NBSP = "\u00a0";
const candidates = (n: number): string =>
  `${n}${NBSP}${n === 1 ? "offener Kandidat" : "offene Kandidaten"}`;

/**
 * The zones below the buffer, each with the warning text; `nextAction` is `null` while nothing is missing. `discoverable`
 * holds the zone numbers that have an undecided catalog species (`ZoneStockSource.discoverable`, US-ENT-07). Entdecken is
 * decided per zone: `discoverZone` is the first warned zone in it, `null` when no warned zone is.
 */
export function replenishment(
  open: readonly WishRow[],
  zones: readonly ZoneStock[],
  buffer: number = REPLENISH_BUFFER,
  discoverable: readonly number[] = [],
): Replenishment {
  const low = zones
    .map((z, i) => ({ z, i, n: open.filter((w) => w.targetZoneId === z.zoneId).length }))
    .filter(({ n }) => n < buffer)
    .map(({ z, i, n }) => ({
      zoneId: z.zoneId,
      zoneNumber: i + FIRST_ADULT_ZONE,
      name: z.name,
      open: n,
      text: `${zoneLabel(z.name)} braucht Nachschub (${candidates(n)}).`,
    }));
  const discoverZone = low.find((l) => discoverable.includes(l.zoneNumber))?.zoneNumber ?? null;
  return {
    buffer,
    zones: low,
    discoverZone,
    // "Discover for <zone>" (US-ENT-07) only where a warned zone has an undecided catalog species, linked to the first
    // one; "Fetch suggestions" (US-WUN-04) does not yet exist and is not offered.
    actions: { discover: discoverZone !== null, suggestions: false },
    nextAction:
      low.length === 0
        ? null
        : `Erfasse einen Wunsch mit Ziel-Zone ${low.map((l) => zoneNameAfterZone(l.name)).join(" oder ")} (Formular „Wunsch erfassen“).`,
  };
}
