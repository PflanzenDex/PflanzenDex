import {
  changeRunner,
  lightZoneCreate,
  lightZoneDefault,
  lightZoneUpdate,
  locationDefault,
  locationSetUp,
  locationUpdate,
  type LightWriteSource,
} from "@pflanzendex/core";
import { LocationPostgres, ZonePostgres } from "@pflanzendex/db";
import type { Pool } from "pg";
import { writeRunnerOf } from "./collection";

/**
 * The write tools of the locations and light zones (US-KI-15) over the operations of the app's routes in `light` (KI-R10,
 * FR-KI-14). The two changes keep what the client leaves out (`changeRunner`). The order and the daylight mark of a zone
 * are not filled in: without them `light_zone.update` places the zone by its lux ceiling and keeps the mark.
 */
export function lightWriteSourceFor(pool: Pool): LightWriteSource {
  const zones = new ZonePostgres(pool);
  const locations = new LocationPostgres(pool);
  return {
    create_location: writeRunnerOf(locationSetUp(locations), pool),
    update_location: changeRunner(
      (written) => writeRunnerOf(locationUpdate(locations, written), pool),
      {
        current: async (userId, id) => {
          const own = (await locations.list(userId)).find((l) => l.id === id);
          return own ? { name: own.name, kind: own.kind, lightZoneId: own.lightZoneId } : null;
        },
        sample: { name: "-", kind: "indoor" },
      },
    ),
    create_light_zone: writeRunnerOf(lightZoneCreate(zones), pool),
    update_light_zone: changeRunner(
      (written) => writeRunnerOf(lightZoneUpdate(zones, written), pool),
      {
        current: async (userId, id) => {
          const own = (await zones.list(userId)).find((z) => z.id === id);
          return own ? { name: own.name, luxCeiling: own.luxCeiling, ppfd: own.ppfd } : null;
        },
        sample: { name: "-", luxCeiling: 1 },
      },
    ),
    apply_default_light_zones: writeRunnerOf(lightZoneDefault(zones), pool),
    apply_default_locations: writeRunnerOf(locationDefault(locations, zones), pool),
  };
}
