import {
  exchangeList,
  matchAnswer,
  matchDeck,
  matchUndo,
  matchYes,
  matchYesUndo,
  swapRequest,
  type OfferDependencies,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, reply, withoutKey, write, type AuthEnv } from "../../kernel";
import { exchangeDependencies, matchContext } from "./wiring";

/** Paths the sign-in guard (bearer token) must cover; `POST /offers/:id/request` sits under `/offers`. */
export const EXCHANGE_PATHS = ["/exchange"] as const;

/**
 * An offer as a friend sees it: the account id of the giver stays on the server (P-05, US-QG-05); the giver is named by
 * the display name the keeper stored.
 */
const publicOffer = <T extends { ownerId: string }>(offer: T) => withoutKey(offer, "ownerId");

/** The operations of the exchange over one request's dependencies, for `exchangeRoutes`. */
function exchangePortsOf(pool: Pool, offer: OfferDependencies, clock: () => Date) {
  const deps = exchangeDependencies(pool, offer);
  const context = matchContext(pool, deps, clock);
  return {
    deps,
    context,
    request: swapRequest(deps, clock),
    yes: matchYes(deps, context.answers, clock),
    yesUndo: matchYesUndo(deps, clock),
    answer: matchAnswer(deps, context.answers, clock),
    undo: matchUndo(context.answers),
  };
}

/**
 * The exchange (US-SOZ-09, ADR 0012). Everything runs as the account of the caller; what a friend shows is decided by
 * the database function `friend_offers()` (P-04, P-05).
 * - GET /exchange/offers?timeZone=…[&type=cutting|plant|offshoot][&lack=true]: `{ offers }`, the open offers of
 *   friends with species, type, mode, health details (reason and date only), phase, `lack` ("you lack it", `null` =
 *   unknown), `onWishlist` (a hint, the list is never transmitted, FR-WUN-07) and `requested`
 * - GET /exchange/match?timeZone=…: `{ cards, entries, empty, requested }`, the match deck (US-TAU-01): the same offers narrowed to
 *   species on the own wishlist, each with its `reasons` (the wish, and "fits both ways" when the giver asked for an own offer or marks it as wanted, US-TAU-05), oldest offer first; no score and no ranking (FR-TAU-06).
 *   Each card also names `imageUrl`, `imageSourceUrl` and `imageCredit` (US-QS-32): the catalog picture of its species, its Wikipedia page and its credit, `null` = none known; never a photo of the friend.
 *   `cards` are the offers without an answer plus those answered with Later on an earlier day (US-TAU-06), without any
 *   offer on which the caller has an open request (US-TAU-03: it is listed under Requests); `entries`
 *   are all answers of the caller (No and Later) with `answeredOn`, the `state` of the offer (`open`, `requested`,
 *   `wish_done`, `unavailable`) and the `card` while it is open, so nothing disappears silently (P-10); `empty` names why
 *   there is no card (`no_friends`, `no_wishes`, `no_offers`, `no_match`, `all_requested` when every offer that matches a
 *   wish has my open request, `all_answered` when my No or Later holds the rest) or is `null` (US-TAU-07); `requested` is
 *   the number of matching offers on which I have an open request (US-TAU-02): the summary after the last card counts it
 *   from the server, so a reload keeps it; my own data only, no friend's (P-05)
 * - PUT /exchange/match/:offerId/answer `{ answer: "no" | "later", timeZone }` (with `Idempotency-Key`; US-TAU-02):
 *   stores the private answer of the caller, 200 `{ answeredOn }`; 404 `offer.not_found` for an offer that is no card of
 *   the caller (also for a foreign one, P-05); the giver learns nothing (FR-TAU-02); 409 `swap.already_requested` for a
 *   matching offer on which the caller has an open request (US-TAU-03: decided, the card moves on)
 * - DELETE /exchange/match/:offerId/answer (with `Idempotency-Key`): takes the answer back (undo, "Reconsider", "Remove
 *   from list"), 200 `{ undone: true }`; 404 `offer.not_found` when there is none
 * - POST /exchange/match/:offerId/yes `{ counterSpecimenId? }` (with `Idempotency-Key`; US-TAU-03, US-TAU-05): the same request
 *   as below, without a return unless an own offer is proposed on a card that fits both ways;
 *   201 `{ outcome: "requested", swapId, visibleFrom }` or `{ outcome: "already_requested", swapId: null, visibleFrom: null }`
 *   (no second request); `visibleFrom` is the instant the giver sees the request, 8 s after the Yes (US-TAU-03); the
 *   refusals are those of the request: 404 `offer.not_found` (also for a withdrawn, handed-over or ended offer: one answer,
 *   US-TAU-06), 409 `swap.own_offer`
 * - DELETE /exchange/match/:offerId/yes (with `Idempotency-Key`; US-TAU-02): takes a Yes back while the giver cannot see
 *   it yet (8 s); 200 `{ undone: true }`; 409 `swap.undo_window_closed` once the giver sees it; 404 `swap.not_found` when
 *   I have no open request on that offer
 * - POST /offers/:id/request `{ counterSpecimenId?, counterText? }` (with `Idempotency-Key`): 201 `{ swapId }`; 404
 *   `offer.not_found` (also for a foreign, unknown, withdrawn, handed-over or ended offer), 409 `swap.own_offer`,
 *   `swap.already_requested`, `swap.counter_not_allowed`, `swap.counter_not_shared`, 404 `specimen.not_found`
 */
export function exchangeRoutes(
  pool: Pool,
  offer: OfferDependencies,
  clock: () => Date = () => new Date(),
): Hono<AuthEnv> {
  const idem = { idempotency: new IdempotencyPostgres(pool) };
  // Built per request: an owner's species are read once within one request and never kept for the next (NFR-12).
  const ports = () => exchangePortsOf(pool, offer, clock);
  const routes = new Hono<AuthEnv>();
  routes.get("/exchange/offers", async (c) => {
    const r = await exchangeList(ports().deps, c.get("account").id, c.req.query());
    return r.ok ? c.json({ offers: r.value.offers.map(publicOffer) }) : reply(c, r);
  });
  routes.get("/exchange/match", async (c) => {
    const { deps, context } = ports();
    const r = await matchDeck(deps, context, c.get("account").id, c.req.query());
    if (!r.ok) return reply(c, r);
    return c.json({
      ...r.value,
      cards: r.value.cards.map(publicOffer),
      entries: r.value.entries.map((e) => ({ ...e, card: e.card ? publicOffer(e.card) : null })),
    });
  });
  routes.put("/exchange/match/:offerId/answer", async (c) => {
    const op = ports().answer;
    return write(c, idem, op, {
      input: await body(c, op, { server: { offerId: c.req.param("offerId") } }),
    });
  });
  routes.delete("/exchange/match/:offerId/answer", async (c) =>
    write(c, idem, ports().undo, {
      input: await body(c, [], { server: { offerId: c.req.param("offerId") } }),
    }),
  );
  routes.post("/exchange/match/:offerId/yes", async (c) => {
    const op = ports().yes;
    return write(c, idem, op, {
      input: await body(c, op, { server: { offerId: c.req.param("offerId") } }),
      success: 201,
    });
  });
  routes.delete("/exchange/match/:offerId/yes", async (c) =>
    write(c, idem, ports().yesUndo, {
      input: await body(c, [], { server: { offerId: c.req.param("offerId") } }),
    }),
  );
  routes.post("/offers/:id/request", async (c) => {
    const op = ports().request;
    return write(c, idem, op, {
      input: await body(c, op, { server: { offerId: c.req.param("id") } }),
      success: 201,
    });
  });
  return routes;
}
