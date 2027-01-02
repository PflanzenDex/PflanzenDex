import { isTimeZone, appError, wateringOf, type MeasurementSource } from "@pflanzendex/core";
import { IdempotencyPostgres, SpecimenPostgres, WateringPostgres } from "@pflanzendex/db";
import { Hono, type Context } from "hono";
import type { Pool } from "pg";
import { body, errorBody, readOnly, statusFor, write, type AuthEnv } from "../kernel";
import { wateringDueFor, wateringPlanFor } from "./watering";
import { wateringOperations } from "./watering-operations";

/** The answer to a missing or unknown time zone (NFR-08): the field is named, nothing is guessed. */
function refuseZone(c: Context<AuthEnv>) {
  const e = appError("input.invalid", { details: [{ field: "timeZone", code: "input.invalid" }] });
  return c.json(errorBody(e), statusFor(e));
}

/**
 * Watering without a sensor (US-MON-05), always for the own account (P-04, P-05): `GET /watering/due?timeZone=` lists
 * the plants that are due today (derived on every request, nothing stored, P-01); `GET /watering/plan?timeZone=` lists the
 * plants of the page "Gießen", due now or within the next 7 days, with their name, species and photo (WL-2, WL-3); `POST /watering`
 * logs "watered" for one or several specimens (P-03, `Idempotency-Key`); `POST /watering/batch` does the same for several
 * and saves the others when one is refused (US-BES-20), and answers `onboarding.keeper_off` while the switch
 * `batch_actions` is off; `GET /specimens/:id/watering` says when one plant was watered last, for its page (issue 3124,
 * covered by the guard of `/specimens`). The guard is applied by the app.
 */
export function wateringRoutes(
  pool: Pool,
  clock: () => Date,
  photos: MeasurementSource,
): Hono<AuthEnv> {
  // The undo of "Gegossen" (US-QS-32) is the same factory: the same rules of the write, reversed.
  const { water, unwater, waterBatch } = wateringOperations(pool, clock);
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const read = { specimens: new SpecimenPostgres(pool), watering: new WateringPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  routes.get(
    "/specimens/:id/watering",
    readOnly(async (c) => {
      const r = await wateringOf(read, c.get("account").id, c.req.param("id") ?? "");
      return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
    }),
  );
  routes.get(
    "/watering/due",
    readOnly(async (c) => {
      const zone = c.req.query("timeZone");
      if (!isTimeZone(zone)) return refuseZone(c);
      return c.json({ due: await wateringDueFor(pool, c.get("account").id, zone, clock()) });
    }),
  );
  routes.get(
    "/watering/plan",
    readOnly(async (c) => {
      const zone = c.req.query("timeZone");
      if (!isTimeZone(zone)) return refuseZone(c);
      const rows = await wateringPlanFor(pool, photos, c.get("account").id, {
        timeZone: zone,
        now: clock(),
      });
      return c.json({ rows });
    }),
  );
  routes.post("/watering", async (c) => write(c, writes, water, { input: await body(c, water) }));
  // Several plants at once, each one saved on its own (US-BES-20).
  routes.post("/watering/batch", async (c) =>
    write(c, writes, waterBatch, { input: await body(c, waterBatch) }),
  );
  // The undo of "Gegossen" (US-QS-32): today's manual entries of the given specimens are removed again.
  routes.post("/watering/unwater", async (c) =>
    write(c, writes, unwater, { input: await body(c, unwater) }),
  );
  return routes;
}
