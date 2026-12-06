import {
  DECK_NUMBER_MAX,
  ZONE_FILTER_MAX,
  ZONE_FILTER_MIN,
  appError,
  discoverDecide,
  discoverUndo,
  isTimeZone,
  NO_APP_RARITY,
  suggestions,
  type SuggestionsDependencies,
  type ZoneStockSource,
} from "@pflanzendex/core";
import {
  DecisionsPostgres,
  IdempotencyPostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  TaxonAttributesPostgres,
  TaxonomyPostgres,
  WishesPostgres,
} from "@pflanzendex/db";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import type { Pool } from "pg";
import { body, errorBody, write, type AuthEnv } from "../kernel";
import { zoneStockFor } from "../zone-stock";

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
 * Decisions (US-ENT-04): `POST /discover/decisions` `{ species, decision: yes|no|later, timeZone }` (with
 * `Idempotency-Key`) runs `discover.decide` and answers `{ decision, saved }`; Yes writes an open wish with
 * `source: discover`, No a discarded one, Later nothing. A species that is not suggested to the account is refused with
 * 409 `discover.not_suggested`. The decision is as private as the wishlist (P-04, FR-ENT-08).
 * Undo (US-ENT-04): `POST /discover/decisions/undo` `{ species }` (with `Idempotency-Key`) runs `discover.undo` and
 * answers `{ undone }`; it takes back the account's last Yes or No only (409 `discover.undo_not_last`, `undo_changed`,
 * `not_a_decision`), and a species without such a decision answers `undone: false`.
 */
export function discoverDependencies(pool: Pool, stock: ZoneStockSource = zoneStockFor(pool)) {
  const specimens = new SpecimenPostgres(pool);
  const species = new SpeciesPostgres(pool);
  const taxa = new TaxonomyPostgres(pool);
  const deps = {
    ownership: { specimens, species },
    tree: {
      tree: () => taxa.tree(),
      facts: (userId: string) => species.approvedFacts(userId),
      // Discover never uses the rarity (US-POK-13/14: not a criterion): an empty basis.
      appRarity: async () => NO_APP_RARITY,
    },
    wishes: new WishesPostgres(pool),
    stock,
    // The researched attributes with their sources (US-ENT-09); the shared table is readable by every account.
    // The cast only joins the `db` record and the `core` fact types, which are separate packages.
    attributes: new TaxonAttributesPostgres(pool) as NonNullable<
      SuggestionsDependencies["attributes"]
    >,
  };
  return {
    deps,
    decide: discoverDecide({ ...deps, clock: () => new Date() }),
    undo: discoverUndo({ decisions: new DecisionsPostgres(pool) }),
  };
}

export function discoverRoutes(
  pool: Pool,
  auth: MiddlewareHandler,
  stock: ZoneStockSource = zoneStockFor(pool),
): Hono<AuthEnv> {
  const { deps, decide, undo } = discoverDependencies(pool, stock);
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const routes = new Hono<AuthEnv>();
  for (const path of DISCOVER_PATHS) routes.use(`${path}/*`, auth);
  routes.get("/discover/suggestions", async (c) => {
    const timeZone = c.req.query("timeZone");
    const deck = Number(c.req.query("deck") ?? "1");
    if (!isTimeZone(timeZone)) return invalid(c, "timeZone");
    if (!validDeck(deck)) return invalid(c, "deck");
    const zoneQuery = c.req.query("zone");
    const zone = zoneQuery === undefined ? undefined : Number(zoneQuery);
    if (zone !== undefined && !validZone(zone)) return invalid(c, "zone");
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

/** Light zone 2 to 4 of the catalog (US-ENT-07). */
const validZone = (n: number) =>
  Number.isInteger(n) && n >= ZONE_FILTER_MIN && n <= ZONE_FILTER_MAX;

const validDeck = (n: number) => Number.isInteger(n) && n >= 1 && n <= DECK_NUMBER_MAX;
