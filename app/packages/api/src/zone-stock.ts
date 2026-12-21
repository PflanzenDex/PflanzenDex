import {
  REPLENISH_BUFFER,
  cuttingLight,
  zoneDistribution,
  type ZoneStockSource,
} from "@pflanzendex/core";
import {
  CareProfilePostgres,
  ProfilePostgres,
  LocationPostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  ZonePostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { discoverableZones } from "./discover/discover-zones";
import { sharedFindMany, sharedReads } from "./kernel";

/**
 * Wiring in the app root (ADR 0003): the port "stock per light zone" of the wishlist is answered by the light
 * distribution of the collection (US-LIC-02), so both count specimens the same way (zones 2 to 4, `isActive`, cutting
 * light and unknown zones left out). Neither module knows the other; only the app root does. Its reads share the
 * request scope of a GET handler (NFR-12), so a status that reads the stock too does not send them twice.
 */
export function zoneStockFor(pool: Pool): ZoneStockSource {
  const deps = {
    specimens: sharedReads(new SpecimenPostgres(pool), "specimen", ["list"]),
    species: sharedFindMany(new SpeciesPostgres(pool), "species"),
    locations: sharedReads(new LocationPostgres(pool), "location", ["list"]),
    zones: sharedReads(new ZonePostgres(pool), "zone", ["list"]),
    profiles: sharedReads(new CareProfilePostgres(pool), "care-profile", ["list"]),
  };
  // The account row is read by the buffer and by the Discover zones of the same request: one read (NFR-12).
  const accounts = sharedReads(new ProfilePostgres(pool), "profile", ["find"]);
  return {
    async stock(userId) {
      const { zones } = await zoneDistribution(deps, userId);
      return zones.map(({ zone, count }) => ({ zoneId: zone.id, name: zone.name, count }));
    },
    /** The buffer of the account setting (US-ACC-02, US-WUN-02); the default while no profile row exists. */
    async buffer(userId) {
      return (await accounts.find(userId))?.replenishBuffer ?? REPLENISH_BUFFER;
    },
    /** The zone that does not count, the cutting light: only used to name it in the wishlist hints (FR-WUN-03). */
    async uncounted(userId) {
      const lowest = cuttingLight(await deps.zones.list(userId));
      return lowest ? [{ zoneId: lowest.id, name: lowest.name }] : [];
    },
    /** The zones 2 to 4 with an undecided catalog species (US-WUN-02, US-ENT-07), read as the Discover candidates. */
    async discoverable(userId) {
      return discoverableZones(pool, userId, (await accounts.find(userId))?.timeZone);
    },
  };
}
