import { appError } from "@pflanzendex/core";
import { decodeJwt } from "jose";
import type { Hono, MiddlewareHandler } from "hono";
import { errorBody, statusFor } from "../kernel";
import { DEMO_ISSUER } from "./demo-subjects";

// The demo account must stay usable for the next visitor and must link to no other account (US-ACC-07). Its writes that would
// remove it, end its sign-in or link it to another account are refused with `demo.not_available`; reads pass.

const READS = new Set(["GET", "HEAD"]);

/**
 * Whether the bearer token of a request is a demo session token, by its unverified issuer. Only the routing reads it: the
 * sign-in chain of each route verifies the token, and the demo verifier accepts the demo issuer alone. A token that is not a
 * JWT is no demo session, so the seed's own callers never count as one.
 */
export function isDemoBearer(header: string | undefined): boolean {
  const token = /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
  if (!token) return false;
  try {
    return decodeJwt(token).iss === DEMO_ISSUER;
  } catch {
    return false;
  }
}

/** Refuses a write of a demo session with `demo.not_available`; reads pass. Mounted before or behind the sign-in chain. */
export const refuseDemoWrites: MiddlewareHandler = async (c, next) => {
  if (!READS.has(c.req.method) && isDemoBearer(c.req.header("authorization"))) {
    const refusal = appError("demo.not_available");
    return c.json(errorBody(refusal), statusFor(refusal));
  }
  await next();
};

/**
 * Mounts the refusal on the writes that would remove the demo account, end its sign-in or let it join an invitation
 * (US-ACC-07): account deletion, sign out on all devices and the registration with an invitation code. Mounted before those
 * routes, so the refusal does not need the account. Friend, offer and swap routes take `refuseDemoWrites` in their own
 * sign-in chain (friends-bindings.ts).
 */
export function guardDemoAccount(app: Hono): void {
  app.use("/account/deletion", refuseDemoWrites);
  app.use("/account/sessions/*", refuseDemoWrites);
  app.use("/registration/invitation", refuseDemoWrites);
}
