import {
  LEAF_KEEPER_SWITCH,
  keeperOffOf,
  leafLogView,
  leafRecord,
  leafRemove,
} from "@pflanzendex/core";
import {
  IdempotencyPostgres,
  KeeperSwitchPostgres,
  LeavesPostgres,
  SpecimenPostgres,
} from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, write, type AuthEnv } from "../../kernel";
import type { CareOptions } from "../care-routes";
import { plantLogRoutes } from "../plant-log-routes";

/**
 * The body fields of `leaf.record`: its validator reads them in code (no JSON Schema), the specimen comes from the path.
 * A field not listed here is refused (US-QS-32).
 */
const LEAF_RECORD_FIELDS = ["timeZone", "date", "lengthMm", "widthMm", "note"] as const;

/**
 * The leaf log of a plant (US-WAC-07): the list with its count and comparison, one tap or a detailed leaf, and the removal
 * of a leaf logged by mistake. Writes go only through `leaf.record` and `leaf.remove` (P-03, `Idempotency-Key`). While the
 * keeper switch is off the list stays readable (recorded facts, P-12, P-10) and writes are refused with `onboarding.keeper_off`.
 * A foreign or unknown plant answers 404 (P-04).
 */
export function leafRoutes(pool: Pool, opt: CareOptions = {}): Hono<AuthEnv> {
  const specimens = new SpecimenPostgres(pool);
  const leaves = new LeavesPostgres(pool);
  const switches = new KeeperSwitchPostgres(pool);
  const keeperOff = async (userId: string) =>
    keeperOffOf(await switches.list(userId)).has(LEAF_KEEPER_SWITCH);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const record = leafRecord({
    leaves,
    specimens,
    keeperOff,
    clock: opt.clock ?? (() => new Date()),
  });
  const remove = leafRemove({ leaves, keeperOff });
  const routes = new Hono<AuthEnv>();

  plantLogRoutes(routes, {
    path: "/specimens/:id/leaves",
    view: (userId, specimenId) => leafLogView({ leaves, specimens, keeperOff }, userId, specimenId),
    record,
    fields: LEAF_RECORD_FIELDS,
    deps,
  });
  // The delete takes no body: a field in one is refused by name, like any write (US-QS-32).
  routes.delete("/specimens/:id/leaves/:leafId", async (c) =>
    write(c, deps, remove, {
      input: await body(c, [], {
        server: { specimenId: c.req.param("id"), leafId: c.req.param("leafId") },
      }),
    }),
  );
  return routes;
}
