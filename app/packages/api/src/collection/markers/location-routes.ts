import type { LocationUsage, ZoneUsage } from "@pflanzendex/core";
import type { LocationRelease } from "@pflanzendex/db";
import {
  SpecimenPostgres,
  IdempotencyPostgres,
  specimenLocationRelease,
  specimenLocationUsers,
} from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, write, type AuthEnv } from "../../kernel";
import type { SpecimenOperations } from "./specimen-operations";

/**
 * Set the location of a specimen to one of the own locations (US-PHA-03, the action behind the BES-08 hint "location
 * missing"). Writing goes only through `specimen.set_location` (P-03, with `Idempotency-Key`); a foreign or unknown
 * specimen looks the same: 404, a location of another account is `location.not_found` (P-04). The own light zone of a
 * specimen (US-LIC-02, US-BES-04) is set or cleared through `specimen.set_light_zone` the same way; a zone of another
 * account is `light_zone.not_found`. The undo of a location delete (US-LIC-05) gives the new location back to the
 * archived plants that lost the old one, through `specimen.reattach_location`; it is mounted beside the plant routes
 * and names no plant in its path. The undo of a bulk move (US-QS-32) puts several plants back at once, each to its earlier
 * location or to none, through `specimen.restore_locations`: all or nothing.
 */
export function locationRoutes(pool: Pool, ops: SpecimenOperations): Hono<AuthEnv> {
  const { setLocation, setLightZone, reattachLocation, restoreLocations } = ops;
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  routes.post("/specimens/:id/location", async (c) =>
    write(c, deps, setLocation, {
      input: await body(c, setLocation, { server: { specimenId: c.req.param("id") } }),
    }),
  );
  routes.post("/specimens/reattach-location", async (c) =>
    write(c, deps, reattachLocation, { input: await body(c, reattachLocation) }),
  );
  routes.post("/specimens/restore-locations", async (c) =>
    write(c, deps, restoreLocations, { input: await body(c, restoreLocations) }),
  );
  routes.post("/specimens/:id/light-zone", async (c) =>
    write(c, deps, setLightZone, {
      input: await body(c, setLightZone, { server: { specimenId: c.req.param("id") } }),
    }),
  );
  return routes;
}

/** The zone usage of the specimens for `lightRoutes`: a zone that a specimen carries is not deleted unnoticed (US-LIC-05). */
export function specimenZoneUsageFor(pool: Pool): ZoneUsage {
  const specimens = new SpecimenPostgres(pool);
  return { user: (userId, lightZoneId) => specimens.zoneUsers(userId, lightZoneId) };
}

/**
 * The location usage of the specimens for `lightRoutes` (US-LIC-05): the active plants at a location refuse its
 * deletion and are counted for the keeper ("Hier stehen noch 6 Pflanzen"). An archived plant does not refuse it
 * (owner decision 2026-12-13): `specimenLocationReleaseFor` lets it go in the transaction of the delete.
 */
export function specimenLocationUsageFor(pool: Pool): LocationUsage {
  return { user: (userId, locationId) => specimenLocationUsers(pool, userId, locationId) };
}

/** The release step of the specimens for `lightRoutes` (US-LIC-05): the archived plants at a deleted location lose it. */
export function specimenLocationReleaseFor(): LocationRelease {
  return specimenLocationRelease;
}
