import { body, rateLimited, errorBody, statusFor } from "../kernel";
import { Hono } from "hono";
import type { DemoReset } from "./demo-reset";
import type { DemoTokens } from "./demo-tokens";

// The demo routes of the test host (US-ACC-07). They are mounted only while the switch is on; with it off the two paths do
// not exist and answer 404 like any unknown path. Both are public: the demo account is the one visitors may enter.

export type DemoOptions = {
  tokens: DemoTokens;
  /** Resets the demo data before a session, at most once per window (`demoReset`). */
  reset: DemoReset;
  /** The limit on session starts of all callers together (US-ACC-07); the default is 20 per minute. */
  sessionLimit?: { max: number; windowMs: number; now?: () => number };
};

/** Starting value, assumption (US-ACC-07): 20 session starts per minute for all visitors together. */
const SESSION_LIMIT = { max: 20, windowMs: 60_000 };
const MS_PER_SECOND = 1000;

/**
 * A fixed window for all callers together, so an anonymous caller cannot dodge it by sending a new subject with each call.
 * Returns the seconds to wait when the call is over the limit, or `undefined` when it may go on.
 */
function sessionGate(opt: { max: number; windowMs: number; now?: () => number }) {
  const now = opt.now ?? Date.now;
  let windowStart = Number.NEGATIVE_INFINITY;
  let count = 0;
  return (): number | undefined => {
    const at = now();
    if (at - windowStart >= opt.windowMs) {
      windowStart = at;
      count = 0;
    }
    count += 1;
    if (count <= opt.max) return undefined;
    return Math.max(1, Math.ceil((windowStart + opt.windowMs - at) / MS_PER_SECOND));
  };
}

/**
 * `GET /demo` answers `{ enabled: true }`, so the sign-in screen can show its demo button without a build-time flag.
 * `POST /demo/session` counts the start against the limit of all callers, resets the demo data when the window allows it,
 * then answers a session of the demo account: the token, its end in epoch seconds and the profile the app keeps. The answer
 * is not cached. A start over the limit answers 429 `request.rate_limited`; a refused reset answers 503 `demo.reset_unavailable`.
 */
export function demoRoutes(demo: DemoOptions): Hono {
  const routes = new Hono();
  const gate = sessionGate({ ...SESSION_LIMIT, ...demo.sessionLimit });
  routes.get("/demo", (c) => c.json({ enabled: true }));
  routes.post("/demo/session", async (c) => {
    // The rate gate runs first, as on the sign-in routes; then the route takes no fields: an unknown one is refused
    // before the reset runs (US-QS-32).
    const wait = gate();
    if (wait !== undefined) return rateLimited(c, wait);
    await body(c, []);
    const ready = await demo.reset.ready();
    if (!ready.ok) return c.json(errorBody(ready.error), statusFor(ready.error));
    const session = await demo.tokens.issue();
    c.header("Cache-Control", "no-store");
    return c.json(session);
  });
  return routes;
}
