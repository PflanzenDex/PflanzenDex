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
  type Known,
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

/** The repeat-guarded write of a light-zone or location route; the checked body is its input (US-QS-32). */
function writerOf(deps: { idempotency: IdempotencyPostgres }) {
  return <E, A>(
    c: Ctx,
    op: Operation<E, A>,
    input: unknown,
    form: Omit<ResponseShape<A>, "input"> = {},
  ) => writeWith(c, deps, op, { ...form, input });
}

type LightWriter = ReturnType<typeof writerOf>;

/** What the zone and location routes share: the stores, the usages that guard a delete and the write. */
interface LightPorts {
  zones: ZonePostgres;
  locations: LocationPostgres;
  additionalUsage: readonly ZoneUsage[];
  locationUsage: readonly LocationUsage[];
  write: LightWriter;
}

/** The body of an update, with the path's id as the server value (the body may not carry `id`, US-QS-32). */
const withId = (c: Ctx, op: Known) => body(c, op, { server: { id: c.req.param("id") } });

/** The light-zone routes (US-LIC-01, US-LIC-05): the list, the derivation, the defaults, and the create, update and delete of a zone. */
function zoneRoutes(routes: Hono<AuthEnv>, ports: LightPorts): void {
  const { zones, locations, additionalUsage, write } = ports;
  routes.get("/light-zones", async (c) => c.json({ zones: await zones.list(c.get("account").id) }));
  // US-LIC-01: zone of the species, derived from lux need and default level according to the zones of the account (FR-BES-10).
  routes.get("/light-zones/derivation", (c) => derivation(c, zones));
  routes.post("/light-zones/defaults", async (c) => {
    await body(c, []);
    return write(
      c,
      lightZoneDefault(zones),
      {},
      {
        success: 201,
        wrapper: (zoneList) => ({ zones: zoneList }),
      },
    );
  });
  routes.get("/light-zones/:id/users", (c) => zoneUsers(c, zones, [locations, ...additionalUsage]));
  routes.post("/light-zones", async (c) => {
    const op = lightZoneCreate(zones);
    return write(c, op, await body(c, op), { success: 201 });
  });
  routes.put("/light-zones/:id", async (c) => {
    const op = lightZoneUpdate(zones);
    return write(c, op, await withId(c, op));
  });
  routes.delete("/light-zones/:id", async (c) =>
    write(
      c,
      lightZoneDelete(zones, [locations, ...additionalUsage]),
      await body(c, [], { server: { id: c.req.param("id") } }),
    ),
  );
}

/** The location routes (US-LIC-05): the list, the users, the set-up, the defaults, and the update and delete of a location. */
function locationRoutes(routes: Hono<AuthEnv>, ports: LightPorts): void {
  const { zones, locations, locationUsage, write } = ports;
  routes.get("/locations", async (c) =>
    c.json({ locations: await locations.list(c.get("account").id) }),
  );
  routes.get("/locations/:id/users", (c) => locationUsers(c, locations, locationUsage));
  routes.post("/locations", async (c) => {
    const op = locationSetUp(locations);
    return write(c, op, await body(c, op), { success: 201 });
  });
  routes.post("/locations/defaults", async (c) => {
    await body(c, []);
    return write(c, locationDefault(locations, zones), {}, { success: 201 });
  });
  routes.put("/locations/:id", async (c) => {
    const op = locationUpdate(locations);
    return write(c, op, await withId(c, op));
  });
  routes.delete("/locations/:id", async (c) =>
    write(
      c,
      locationDelete(locations, locationUsage),
      await body(c, [], { server: { id: c.req.param("id") } }),
    ),
  );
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
  const ports: LightPorts = {
    zones,
    locations,
    additionalUsage,
    locationUsage,
    write: writerOf({ idempotency: new IdempotencyPostgres(pool) }),
  };
  const routes = new Hono<AuthEnv>();
  zoneRoutes(routes, ports);
  locationRoutes(routes, ports);

  // Hints (US-BES-08): the central hints page follows with BES-08; here LIC-05 supplies its hints.
  routes.get("/hints", async (c) =>
    c.json({ hints: locationHints(await locations.list(c.get("account").id)) }),
  );
  return routes;
}
