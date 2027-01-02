import {
  fertilizingOf,
  monitoringFertilize,
  monitoringFertilizeBatch,
  monitoringUnfertilize,
} from "@pflanzendex/core";
import { FertilizingPostgres, IdempotencyPostgres, SpecimenPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, errorBody, statusFor, write, type AuthEnv } from "../kernel";
import { batchKeeperOff } from "./batch-keeper-off";

/**
 * Fertilizing (US-MON-09), always for the own account (P-04, P-05): `POST /fertilizing` logs "Gedüngt" for one plant on
 * today's date in the keeper's zone (P-03, `Idempotency-Key`); `GET /specimens/:id/fertilizing` answers the date of the
 * latest fertilizing, `null` when none is logged. A foreign or unknown plant answers 404 to both (P-05).
 * `POST /fertilizing/batch` logs it for several plants and saves the others when one is refused, and
 * `POST /fertilizing/unfertilize` takes back that day's entries (US-BES-20); both answer
 * `onboarding.keeper_off` while the switch `batch_actions` is off. The sign-in guard is applied by
 * `monitoringRoutes` (`/fertilizing`) and by the app (`/specimens/*`).
 */
export function fertilizingRoutes(pool: Pool, clock: () => Date): Hono<AuthEnv> {
  const deps = {
    specimens: new SpecimenPostgres(pool),
    fertilizing: new FertilizingPostgres(pool),
    clock,
  };
  const keeperOff = batchKeeperOff(pool);
  const fertilize = monitoringFertilize(deps);
  const fertilizeBatch = monitoringFertilizeBatch({ ...deps, keeperOff });
  const unfertilize = monitoringUnfertilize({ ...deps, keeperOff });
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  routes.get("/specimens/:id/fertilizing", async (c) => {
    const r = await fertilizingOf(deps, c.get("account").id, c.req.param("id"));
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.post("/fertilizing", async (c) =>
    write(c, writes, fertilize, { input: await body(c, fertilize) }),
  );
  routes.post("/fertilizing/batch", async (c) =>
    write(c, writes, fertilizeBatch, { input: await body(c, fertilizeBatch) }),
  );
  routes.post("/fertilizing/unfertilize", async (c) =>
    write(c, writes, unfertilize, { input: await body(c, unfertilize) }),
  );
  return routes;
}
