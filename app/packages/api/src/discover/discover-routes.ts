import {
  DECK_NUMBER_MAX,
  ZONE_FILTER_MAX,
  ZONE_FILTER_MIN,
  appError,
  isTimeZone,
  streamRequestOf,
  suggestionStream,
  suggestions,
  type StreamDependencies,
  type StreamRequest,
  type ZoneStockSource,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import type { Pool } from "pg";
import { body, errorBody, write, type AuthEnv } from "../kernel";
import { discoverDependencies } from "./discover-deps";

/** Paths the sign-in guard (bearer token) must cover. */
const DISCOVER_PATHS = ["/discover"] as const;

/**
 * Discover (US-ENT-01): `GET /discover/suggestions?timeZone=<IANA>&deck=<n>` answers one deck of suggestions as a
 * derived view (P-01): catalog tree, ownership and wishes of the own account only (P-04, P-05); nothing is stored.
 * `deck` starts at 1 and defaults to 1 ("New deck" asks for the next one). Without a valid `timeZone` or `deck` the
 * answer is 400 `input.invalid`. The reasons (US-ENT-03) name the own stock per light zone, read through the port
 * `ZoneStockSource` that the app root fills from the light distribution (US-LIC-02). The guard is applied here, so the module needs only this one line in the app.
 * `zone=<2..4>` (US-ENT-07) filters the deck to one light zone and adds `zoneFilter` (candidates, shortfall against the
 * account's buffer); a zone outside 2 to 4 is 400 `input.invalid`.
 * `limit=<1..10>` (default 3) or a `hold` parameter answers one page of the day's stream instead of a deck (US-ENT-12):
 * `{ suggestions, empty, zoneFilter, more }`. `hold` repeats once per card the client holds (its Latin name, in stack
 * order, at most 30); a held card is never handed out again. `deck` together with either is 400; a bad `limit` or `hold`
 * is 400 naming that field; the deck answer is unchanged when neither is sent. The stack is random, not a catalog order,
 * and the same account gets the same page for the same state (seeded draw, no clock).
 * Decisions (US-ENT-04): `POST /discover/decisions` `{ species, decision: yes|no|later, timeZone }` (with
 * `Idempotency-Key`) runs `discover.decide` and answers `{ decision, saved }`; Yes writes an open wish with
 * `source: discover`, No a discarded one, Later a postponement (US-ENT-12, DM-ENT-02) and no wish. A species that is not
 * suggested to the account is refused with 409 `discover.not_suggested`. The decision is as private as the wishlist
 * (P-04, FR-ENT-08).
 * Undo (US-ENT-04): `POST /discover/decisions/undo` `{ species }` (with `Idempotency-Key`) runs `discover.undo` and
 * answers `{ undone }`; it takes back the account's last Yes or No only (409 `discover.undo_not_last`, `undo_changed`,
 * `not_a_decision`), and a species without such a decision answers `undone: false`.
 */
export function discoverRoutes(
  pool: Pool,
  auth: MiddlewareHandler,
  stock: ZoneStockSource,
): Hono<AuthEnv> {
  const { deps, streamDeps, decide, undo } = discoverDependencies(pool, stock);
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  for (const path of DISCOVER_PATHS) routes.use(`${path}/*`, auth);
  routes.get("/discover/suggestions", async (c) => {
    const timeZone = c.req.query("timeZone");
    const stream = streamRequestOf({
      deck: c.req.query("deck"),
      limit: c.req.query("limit"),
      hold: c.req.queries("hold"),
    });
    if (!isTimeZone(timeZone)) return invalid(c, "timeZone");
    if (stream !== null) {
      if (!stream.ok) return c.json(errorBody(stream.error), 400);
      return streamAnswer(c, streamDeps, timeZone, stream.value);
    }
    const deck = Number(c.req.query("deck") ?? "1");
    if (!validDeck(deck)) return invalid(c, "deck");
    const zone = zoneOf(c);
    if (zone === null) return invalid(c, "zone");
    return c.json(
      await suggestions(
        deps,
        c.get("account").id,
        timeZone,
        zone === undefined ? { deck } : { deck, zone },
      ),
    );
  });
  routes.post("/discover/decisions", async (c) =>
    write(c, writes, decide, { input: await body(c) }),
  );
  routes.post("/discover/decisions/undo", async (c) =>
    write(c, writes, undo, { input: await body(c) }),
  );
  return routes;
}

const invalid = (c: Context<AuthEnv>, field: string) =>
  c.json(
    errorBody(appError("input.invalid", { details: [{ field, code: "input.invalid" }] })),
    400,
  );

/** One page of the day's stream (US-ENT-12); the zone is checked as for a deck (US-ENT-07). */
async function streamAnswer(
  c: Context<AuthEnv>,
  deps: StreamDependencies,
  timeZone: string,
  request: StreamRequest,
) {
  const zone = zoneOf(c);
  if (zone === null) return invalid(c, "zone");
  return c.json(
    await suggestionStream(
      deps,
      c.get("account").id,
      timeZone,
      zone === undefined ? request : { ...request, zone },
    ),
  );
}

/** The light zone of the query (US-ENT-07): `undefined` when not sent, `null` when it is not 2 to 4. */
const zoneOf = (c: Context<AuthEnv>): number | undefined | null => {
  const raw = c.req.query("zone");
  if (raw === undefined) return undefined;
  const zone = Number(raw);
  return validZone(zone) ? zone : null;
};

/** Light zone 2 to 4 of the catalog (US-ENT-07). */
const validZone = (n: number) =>
  Number.isInteger(n) && n >= ZONE_FILTER_MIN && n <= ZONE_FILTER_MAX;

const validDeck = (n: number) => Number.isInteger(n) && n >= 1 && n <= DECK_NUMBER_MAX;
