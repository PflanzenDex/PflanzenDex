import {
  speciesLoad,
  speciesSearch,
  speciesPropose,
  speciesRepropose,
  appError,
} from "@pflanzendex/core";
import { SpeciesPostgres, IdempotencyPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { errorBody, body, write, type AuthEnv } from "../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const SPECIES_PATHS = ["/species"] as const;

/**
 * Species catalog (US-BES-01). Reading returns what the account may see: approved species and its own
 * proposals (FR-BES-11). Writing goes only through `species.propose` and `catalog.repropose` (review status `proposal`,
 * P-03; a rejected proposal goes back to the queue in place, US-BES-10). A foreign or unknown species looks the same: 404.
 */
export function speciesRoutes(pool: Pool): Hono<AuthEnv> {
  const species = new SpeciesPostgres(pool);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();

  // The answer: `species` (the shown hits, at most the cap of FR-BES-24) and `more`, true when more species match.
  routes.get("/species", async (c) =>
    c.json(await speciesSearch(species, c.get("account").id, c.req.query("q") ?? "")),
  );
  routes.get("/species/:id", async (c) => {
    const found = await speciesLoad(species, c.get("account").id, c.req.param("id"));
    return found ? c.json(found) : c.json(errorBody(appError("species.not_found")), 404);
  });
  routes.post("/species", async (c) =>
    write(c, deps, speciesPropose(species), { input: await body(c), success: 201 }),
  );
  // Proposes a rejected proposal of the caller again, in place (US-BES-10, Q-166); the id comes from the path.
  routes.post("/species/:id/repropose", async (c) =>
    write(c, deps, speciesRepropose(species), {
      input: { ...(await body(c)), id: c.req.param("id") },
      success: 200,
    }),
  );
  return routes;
}
