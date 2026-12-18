import { Hono } from "hono";
import type { DemoReset } from "./demo-reset";
import type { DemoTokens } from "./demo-tokens";

// The demo routes of the test host (US-ACC-07). They are mounted only while the switch is on; with it off the two paths do
// not exist and answer 404 like any unknown path. Both are public: the demo account is the one visitors may enter.

export type DemoOptions = {
  tokens: DemoTokens;
  /** Resets the demo data before a session, at most once per window (`demoReset`). */
  reset: DemoReset;
};

/**
 * `GET /demo` answers `{ enabled: true }`, so the sign-in screen can show its demo button without a build-time flag.
 * `POST /demo/session` resets the demo data when the window allows it, then answers a session of the demo account: the
 * token, its end in epoch seconds and the profile the app keeps. The answer is not cached.
 */
export function demoRoutes(demo: DemoOptions): Hono {
  const routes = new Hono();
  routes.get("/demo", (c) => c.json({ enabled: true }));
  routes.post("/demo/session", async (c) => {
    await demo.reset.ready();
    const session = await demo.tokens.issue();
    c.header("Cache-Control", "no-store");
    return c.json(session);
  });
  return routes;
}
