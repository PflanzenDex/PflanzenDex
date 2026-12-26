import {
  lightZoneUpdate,
  lightZoneCreate,
  lightZoneDelete,
  lightZoneDefault,
  lightZoneUsersOf,
  locationUpdate,
  locationDefault,
  locationDelete,
  locationUsersOf,
  locationSetUp,
  locationHints,
  zoneDeriveReviewed,
  type Operation,
  type ZoneUsage,
  type LocationUsage,
} from "@pflanzendex/core";
import {
  IdempotencyPostgres,
  LocationPostgres,
  ZonePostgres,
  type LocationRelease,
} from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import {
  errorBody,
  statusFor,
  body,
  write as writeWith,
  type ResponseShape,
  type AuthEnv,
  type Ctx,
} from "../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const LIGHT_PATHS = ["/light-zones", "/locations", "/hints"] as const;

async function derivation(c: Ctx, zones: ZonePostgres) {
  const numberFormat = (name: string) => Number(c.req.query(name) ?? Number.NaN);
  const r = zoneDeriveReviewed(
    {
      lightDemandLux: numberFormat("lightDemandLux"),
      standardLevel: numberFormat("standardLevel"),
      softLeaf: c.req.query("softLeaf") === "true",
    },
    await zones.list(c.get("account").id),
  );
  return r.ok ? c.json(r.value) : c.json(errorBody(r.error), 400);
}

/** US-LIC-05: what stands at one location (the sheet counts the plants from it); a foreign or unknown one is 404. */
async function locationUsers(c: Ctx, locations: LocationPostgres, usage: readonly LocationUsage[]) {
  const r = await locationUsersOf(locations, usage, c.get("account").id, c.req.param("id") ?? "");
  return r.ok ? c.json({ users: r.value }) : c.json(errorBody(r.error), statusFor(r.error));
}

/** US-LIC-05: who uses one zone, so the edit sheet shows the reason before the delete; a foreign or unknown one is 404. */
async function zoneUsers(c: Ctx, zones: ZonePostgres, usage: readonly ZoneUsage[]) {
  const r = await lightZoneUsersOf(zones, usage, c.get("account").id, c.req.param("id") ?? "");
  return r.ok ? c.json({ users: r.value }) : c.json(errorBody(r.error), statusFor(r.error));
}

/**
 * Locations and light zones (US-LIC-05). Writes go only through the operations of `core`
 * (validation, repeat guard via `Idempotency-Key`), reads through the adapters under `withAccount`.
 *
 * Boundary: species and specimens (BES-02) link no zone, so they need no source: a specimen reaches a zone
 * only through its location, which the location source already reports. Whoever first lets a field point to a zone
 * (zone override of cuttings BES-04, care profile BES-09) supplies its source via `additionalUsage`.
 *
 * A location delete runs `locationRelease` first in the same transaction (US-LIC-05): the archived plants at the
 * location lose it, and the answer `{ id, released }` names them for the undo. An active plant, a care profile or a
 * sensor refuses the delete and undoes the release.
 */
export function lightRoutes(
  pool: Pool,
  additionalUsage: readonly ZoneUsage[] = [],
  locationUsage: readonly LocationUsage[] = [],
  locationRelease: readonly LocationRelease[] = [],
): Hono<AuthEnv> {
  const zones = new ZonePostgres(pool);
  const locations = new LocationPostgres(pool, locationRelease);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();

  const write = <E, A>(
    c: Ctx,
    op: Operation<E, A>,
    input: unknown,
    form: Omit<ResponseShape<A>, "input"> = {},
  ) => writeWith(c, deps, op, { ...form, input });
  const withId = async (c: Ctx) => ({ ...(await body(c)), id: c.req.param("id") });

  routes.get("/light-zones", async (c) => c.json({ zones: await zones.list(c.get("account").id) }));
  // US-LIC-01: zone of the species, derived from lux need and default level according to the zones of the account (FR-BES-10).
  routes.get("/light-zones/derivation", (c) => derivation(c, zones));
  routes.post("/light-zones/defaults", async (c) =>
    write(
      c,
      lightZoneDefault(zones),
      {},
      {
        success: 201,
        wrapper: (zoneList) => ({ zones: zoneList }),
      },
    ),
  );
  routes.get("/light-zones/:id/users", (c) => zoneUsers(c, zones, [locations, ...additionalUsage]));
  routes.post("/light-zones", async (c) =>
    write(c, lightZoneCreate(zones), await body(c), { success: 201 }),
  );
  routes.put("/light-zones/:id", async (c) => write(c, lightZoneUpdate(zones), await withId(c)));
  routes.delete("/light-zones/:id", async (c) =>
    write(c, lightZoneDelete(zones, [locations, ...additionalUsage]), {
      id: c.req.param("id"),
    }),
  );

  routes.get("/locations", async (c) =>
    c.json({ locations: await locations.list(c.get("account").id) }),
  );
  routes.get("/locations/:id/users", (c) => locationUsers(c, locations, locationUsage));
  routes.post("/locations", async (c) =>
    write(c, locationSetUp(locations), await body(c), { success: 201 }),
  );
  routes.post("/locations/defaults", async (c) =>
    write(c, locationDefault(locations, zones), {}, { success: 201 }),
  );
  routes.put("/locations/:id", async (c) => write(c, locationUpdate(locations), await withId(c)));
  routes.delete("/locations/:id", async (c) =>
    write(c, locationDelete(locations, locationUsage), { id: c.req.param("id") }),
  );

  // Hints (US-BES-08): the central hints page follows with BES-08; here LIC-05 supplies its hints.
  routes.get("/hints", async (c) =>
    c.json({ hints: locationHints(await locations.list(c.get("account").id)) }),
  );
  return routes;
}
