import {
  parseSpeciesSearchParams,
  speciesLoadWithSources,
  speciesSearch,
  speciesPropose,
  speciesRepropose,
  appError,
} from "@pflanzendex/core";
import {
  SpeciesPostgres,
  SpeciesSourcesPostgres,
  IdempotencyPostgres,
  type CaughtSpecies,
} from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { errorBody, body, write, type AuthEnv } from "../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const SPECIES_PATHS = ["/species"] as const;

/**
 * Species catalog (US-BES-01). Reading returns what the account may see: approved species and its own
 * proposals (FR-BES-11). Writing goes only through `species.propose` and `catalog.repropose` (review status `proposal`,
 * P-03; a rejected proposal goes back to the queue in place, US-BES-10). A foreign or unknown species looks the same: 404.
 * `caught` is the port of the filter `uncaught` that the module `collection` implements (ADR 0003); the root composes it.
 */
export function speciesRoutes(pool: Pool, caught: CaughtSpecies): Hono<AuthEnv> {
  const species = new SpeciesPostgres(pool, caught);
  const sources = new SpeciesSourcesPostgres(pool);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();

  // One part of the search (FR-BES-24): `species` (at most the cap), `more` (true when more species match) and `next`, the
  // opaque cursor for `after` (`null` on the last part). `difficulty`, `own` and `uncaught` filter over all species; a
  // refused value is `species.invalid_query` (400) naming the field, nothing is corrected.
  routes.get("/species", async (c) => {
    const parsed = parseSpeciesSearchParams({
      difficulty: c.req.query("difficulty"),
      own: c.req.query("own"),
      uncaught: c.req.query("uncaught"),
      after: c.req.query("after"),
    });
    if (!parsed.ok) {
      const details = [{ field: parsed.field, code: "species.invalid_query" as const }];
      return c.json(errorBody(appError("species.invalid_query", { details })), 400);
    }
    return c.json(
      await speciesSearch(species, c.get("account").id, c.req.query("q") ?? "", parsed.options),
    );
  });
  // One species with the open source of each field that has one (`fieldSources`, FR-BES-25, US-POK-09).
  routes.get("/species/:id", async (c) => {
    const id = c.req.param("id");
    const found = await speciesLoadWithSources(species, sources, c.get("account").id, id);
    return found ? c.json(found) : c.json(errorBody(appError("species.not_found")), 404);
  });
  routes.post("/species", async (c) => {
    const propose = speciesPropose(species);
    return write(c, deps, propose, { input: await body(c, propose), success: 201 });
  });
  // Proposes a rejected proposal of the caller again, in place (US-BES-10, Q-166); the id comes from the path. The
  // body carries the values of a proposal, so it is checked against the proposal's fields (`speciesSchema`).
  routes.post("/species/:id/repropose", async (c) => {
    const propose = speciesPropose(species);
    return write(c, deps, speciesRepropose(species), {
      input: await body(c, propose, { server: { id: c.req.param("id") } }),
      success: 200,
    });
  });
  return routes;
}
