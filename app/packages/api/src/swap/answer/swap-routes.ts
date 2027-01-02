import {
  NO_TARGET_LOCATION,
  appError,
  isTimeZone,
  swapAnswer,
  swapCounter,
  swapHandover,
  swapHistory,
  swapOverview,
  swapProvenance,
  type ProvenanceSource,
  type SwappedSource,
  type TargetLocationSource,
} from "@pflanzendex/core";
import { IdempotencyPostgres, SpeciesPostgres, SwapsPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, errorBody, statusFor, withoutKey, write, type AuthEnv } from "../../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const SWAP_PATHS = ["/swaps"] as const;

/**
 * Swaps between friends (US-SOZ-10, ADR 0012). Each account reads and changes only its own side (P-04).
 * - GET /swaps[?timeZone=…]: `{ received, sent }`, my side of every swap (requests for my offers and requests I sent) with
 *   the state, the counter-offer, the reason of a decline and the cause of an automatic end; a swap behind an ended
 *   friendship is canceled first. With a time zone, a received request carries `counterChangedOn`, the local date of the
 *   last change of its counter-offer (null = never changed; US-SOZ-10); an invalid zone is 400 `input.invalid`
 * - GET /swaps/history: `{ entries }`, the finished swaps (handed over, declined, canceled, withdrawn), newest first, each with
 *   date, friend (the name stored at the request, so it stays after the friendship ended), `given`/`received`, species,
 *   status, reason and cause (US-SOZ-13); a route before `/swaps/:id/...` is not needed, the paths differ
 * - POST /swaps/:id/answer `{ action: accept|decline|propose|cancel|withdraw, reason?, proposal? }` (with
 *   `Idempotency-Key`): 200 `{ status }`; 404 `swap.not_found`, 409 `swap.not_allowed`, `swap.wrong_state`,
 *   `offer.not_active` (the offer is withdrawn or reserved for another), `swap.friendship_ended`, `swap.not_visible_yet`
 *   (an accept of a request the giver cannot see yet; nothing is written)
 * - POST /swaps/:id/counter `{ counterSpecimenId?, counterText? }` (with `Idempotency-Key`; US-SOZ-10, issue 2999): the
 *   requester changes the counter-offer of an open request (`null` for both takes it back); 200 `{ swapId, changed }`,
 *   `changed` false for an unchanged counter-offer (nothing written); 409 `swap.counter_closed` (the giver answered),
 *   `swap.not_allowed` (the giver calls), `swap.counter_not_allowed` (a gift), `swap.counter_not_shared`,
 *   `swap.friendship_ended`; 404 `swap.not_found`, `specimen.not_found`; a refusal changes nothing
 * - POST /swaps/:id/handover `{ timeZone, marker? }` (with `Idempotency-Key`, US-SOZ-11): confirms the handover of an
 *   accepted swap; 200 `{ status: "waiting" }` until both sides confirmed, then `{ status: "handed_over",
 *   receivedSpecimenId }` (`null` for the giver; the giver's specimen is archived and the recipient gets a new one, in one transaction);
 *   409 `specimen.marker_required` (the recipient names a marker), `specimen.name_taken`, `swap.wrong_state`,
 *   `swap.friendship_ended`, 404 `swap.not_found`, `species.not_found`, `specimen.not_found`; a refusal changes nothing
 */
export function swapRoutes(
  pool: Pool,
  clock: () => Date = () => new Date(),
  targetLocation: TargetLocationSource = NO_TARGET_LOCATION,
): Hono<AuthEnv> {
  const swaps = new SwapsPostgres(pool);
  const idem = { idempotency: new IdempotencyPostgres(pool) };
  const answer = swapAnswer({ swaps });
  const counter = swapCounter({ swaps });
  const handover = swapHandover({
    swaps,
    species: new SpeciesPostgres(pool),
    targetLocation,
    clock,
  });
  const routes = new Hono<AuthEnv>();
  routes.get("/swaps", async (c) => {
    const timeZone = c.req.query("timeZone");
    if (timeZone !== undefined && !isTimeZone(timeZone)) {
      const error = appError("input.invalid", {
        details: [{ field: "timeZone", code: "input.invalid" }],
      });
      return c.json(errorBody(error), statusFor(error));
    }
    const overview = await swapOverview({ swaps }, c.get("account").id, clock(), timeZone);
    return c.json({
      received: overview.received.map(publicSide),
      sent: overview.sent.map(publicSide),
    });
  });
  routes.get("/swaps/history", async (c) =>
    c.json(await swapHistory({ swaps }, c.get("account").id, clock())),
  );
  // The answer's validator names its fields in code, not in a JSON Schema: they are listed here (action, reason, proposal).
  routes.post("/swaps/:id/answer", async (c) =>
    write(c, idem, answer, {
      input: await body(c, ["action", "reason", "proposal"], {
        server: { swapId: c.req.param("id") },
      }),
    }),
  );
  routes.post("/swaps/:id/counter", async (c) =>
    write(c, idem, counter, {
      input: await body(c, counter, { server: { swapId: c.req.param("id") } }),
    }),
  );
  routes.post("/swaps/:id/handover", async (c) =>
    write(c, idem, handover, {
      input: await body(c, handover, { server: { swapId: c.req.param("id") } }),
    }),
  );
  return routes;
}

/**
 * One side of a swap as the screen gets it: the account id of the other side stays on the server (P-05, US-QG-05); the
 * friend is named by the display name stored at the request.
 */
const publicSide = <T extends { otherId: string | null }>(side: T) => withoutKey(side, "otherId");

/** The hook after ending a friendship (ADR 0012): cancels the open swaps that lost their friendship. */
export const cancelOrphanedSwaps = (pool: Pool) => {
  const swaps = new SwapsPostgres(pool);
  return async (userId: string): Promise<void> => void (await swaps.cancelOrphaned(userId));
};

/** The port "Provenance per specimen" of the specimen cards (US-SOZ-13), fed by the handed-over swaps (ADR 0012). */
export const provenanceSourceFor = (pool: Pool): ProvenanceSource =>
  swapProvenance({ swaps: new SwapsPostgres(pool) });

/** The port "handed-over swaps I took part in" of the feed (US-SOZ-05, ADR 0012): `social` defines it, `swap` answers it. */
export const swappedSourceFor = (pool: Pool): SwappedSource => {
  const swaps = new SwapsPostgres(pool);
  return {
    async handedOver(userId) {
      return (await swaps.list(userId))
        .filter((s) => s.status === "handed_over" && s.handedOverAt !== null)
        .map((s) => ({
          otherId: s.otherId,
          date: s.handedOverAt as string,
          speciesLatin: s.speciesLatin,
          speciesGerman: s.speciesGerman,
          direction: s.role === "giver" ? ("given" as const) : ("received" as const),
        }));
    },
  };
};
