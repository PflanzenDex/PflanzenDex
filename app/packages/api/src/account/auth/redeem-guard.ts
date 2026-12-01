import type { MiddlewareHandler } from "hono";
import { rateLimited, type redeemGate } from "../../kernel";
import { notSignedIn, verifiedIdentity } from "./middleware";
import type { TokenVerifier } from "./token";

/**
 * The limit of redeeming a code (US-ACC-05 issue 305, US-SOZ-01 IL-15) as a guard in front of a route: it verifies the
 * bearer token without the database, then asks `gate` with the subject and the first address of `X-Forwarded-For`. A
 * forged token gets 401 and uses up no attempt; a refused attempt gets 429 `request.rate_limited` with `Retry-After` and
 * counts nowhere, and nothing reaches the database. Put it before the sign-in guard of the route, so a refusal costs no
 * account lookup either.
 */
export function redeemGuard(
  verifier: TokenVerifier,
  gate: ReturnType<typeof redeemGate>,
): MiddlewareHandler {
  return async (c, next) => {
    const identity = await verifiedIdentity(c, verifier);
    if (!identity) return notSignedIn(c);
    const wait = gate(identity.subject, c.req.header("X-Forwarded-For"));
    if (wait !== undefined) return rateLimited(c, wait);
    await next();
  };
}
