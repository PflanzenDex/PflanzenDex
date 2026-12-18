import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { demoReset } from "./demo-reset";
import { demoRoutes } from "./demo-routes";
import { createDemoTokens } from "./demo-tokens";

// US-ACC-07: the demo routes answer their limits as errors with a stable code (P-10), and a session start is counted for all
// callers together, so a caller with new subjects cannot dodge the limit.
async function server(opt: { clock: () => number; max: number; resetFails?: boolean }) {
  const tokens = await createDemoTokens(opt.clock);
  const reset = demoReset({
    reset: async () => {
      if (opt.resetFails) throw new Error("storage unreachable");
    },
    now: opt.clock,
    timeoutMs: 1_000,
  });
  const app = new Hono();
  app.route(
    "/",
    demoRoutes({ tokens, reset, sessionLimit: { max: opt.max, windowMs: 60_000, now: opt.clock } }),
  );
  return app;
}

describe("US-ACC-07 the demo routes and their limits", () => {
  it("US-ACC-07 counts session starts of all callers together: the start over the limit answers 429 request.rate_limited", async () => {
    let clock = 1_000_000;
    const app = await server({ clock: () => clock, max: 2 });
    const starts = [];
    for (let i = 0; i < 2; i++) starts.push(await app.request("/demo/session", { method: "POST" }));
    expect(starts.map((r) => r.status)).toEqual([200, 200]);
    const over = await app.request("/demo/session", { method: "POST" });
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toBe("60");
    expect(await over.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    clock += 60_000;
    expect((await app.request("/demo/session", { method: "POST" })).status).toBe(200);
  });

  it("US-ACC-07 answers 503 demo.reset_unavailable when the reset failed, and issues no session", async () => {
    const app = await server({ clock: () => 0, max: 20, resetFails: true });
    const res = await app.request("/demo/session", { method: "POST" });
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBeNull();
    expect(await res.json()).toMatchObject({ error: { code: "demo.reset_unavailable" } });
  });

  it("US-ACC-07 answers the switch as enabled and a session with no-store", async () => {
    const app = await server({ clock: () => 0, max: 20 });
    expect(await (await app.request("/demo")).json()).toEqual({ enabled: true });
    const res = await app.request("/demo/session", { method: "POST" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
