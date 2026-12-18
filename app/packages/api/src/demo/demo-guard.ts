import { appError } from "@pflanzendex/core";
import type { Hono, MiddlewareHandler } from "hono";
import { errorBody, statusFor, type AuthEnv } from "../kernel";
import { isDemoSubject } from "./demo-subjects";

// The demo account must stay usable for the next visitor (US-ACC-07). Its writes that would remove it or end its sign-in
// are refused: account deletion and sign out on all devices, which both reach the sign-in service or erase the account.

const READS = new Set(["GET", "HEAD"]);

/** Refuses a write of a demo account with `demo.not_available`; reads pass. Mounted behind `authentication`. */
export const refuseDemoWrites: MiddlewareHandler<AuthEnv> = async (c, next) => {
  if (!READS.has(c.req.method) && isDemoSubject(c.get("account").data.subject)) {
    const refusal = appError("demo.not_available");
    return c.json(errorBody(refusal), statusFor(refusal));
  }
  await next();
};

/** Mounts the refusal on the account writes that would remove the demo account or end its sign-in (US-ACC-07). */
export function guardDemoAccount(app: Hono): void {
  app.use("/account/deletion", refuseDemoWrites);
  app.use("/account/sessions/*", refuseDemoWrites);
}
