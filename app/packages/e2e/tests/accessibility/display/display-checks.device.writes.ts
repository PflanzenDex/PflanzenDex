import { expect, test, type BrowserContext, type Route } from "@playwright/test";
import { applyScreenWrites } from "../../../support/display/one-screen/fit.expect";
import type { Screen } from "../../../support/display/one-screen/register";

// Self-test of the refused write on the device check (US-DEV-01, issue 2676): pure, no browser. The emulated cells and the real
// phone call one helper, `applyScreenWrites`, so the refused write of a screen is answered in the browser on both and never reaches
// the API. Registered from display-checks.device.self.spec.ts.

const API = "http://localhost:3000";
const reply = {
  method: "PUT" as const,
  path: "/exchange/match/*/answer",
  status: 409,
  body: { error: { code: "swap.already_requested", text: "x" } },
};

const entry = (over: Partial<Screen>): Screen => ({
  id: "match",
  account: "test3",
  path: "/",
  kind: "deck",
  state: "card",
  ...over,
});

type Fulfill = Parameters<Route["fulfill"]>[0];
type Registered = { match: (url: URL) => boolean; handle: (route: Route) => unknown };

/** A context that keeps the routes that `applyScreenWrites` registers, in order, and `ask`: what a route does with a request. */
function writesContext() {
  const routes: Registered[] = [];
  const context = {
    route: async (match: Registered["match"], handle: Registered["handle"]) => {
      routes.push({ match, handle });
    },
  } as unknown as BrowserContext;
  const ask = (at: number, method: string, url: string) => {
    const sent: { fulfilled?: Fulfill; aborted?: boolean; passed?: boolean } = {};
    const found = routes[at];
    if (!found?.match(new URL(url))) return { routed: false, sent };
    const route = {
      request: () => ({
        method: () => method,
        headers: () => ({ origin: "http://localhost:5173" }),
      }),
      fulfill: async (options: Fulfill) => void (sent.fulfilled = options),
      abort: async () => void (sent.aborted = true),
      continue: async () => void (sent.passed = true),
      fallback: async () => void (sent.passed = true),
    } as unknown as Route;
    void found.handle(route);
    return { routed: true, sent };
  };
  return { routes, context, ask };
}

export function writesSelfTests(): void {
  test.describe("US-DEV-01 self-test: the refused write of a screen is answered in the browser", () => {
    writesTests();
  });
}

function writesTests(): void {
  const steps = [{ css: "button" }];

  test("US-DEV-01 issue 2676 a screen with a failing path and a reply registers both routes on the context, the fail route first", async () => {
    const { routes, context, ask } = writesContext();
    await applyScreenWrites(context, entry({ steps, fail: "/exchange/matches", reply }), API);
    expect(routes).toHaveLength(2);
    expect(ask(0, "GET", `${API}/exchange/matches`).sent.aborted).toBe(true);
    expect(ask(0, "PUT", `${API}/exchange/match/offer-1/answer`).routed).toBe(false);
    expect(ask(1, "GET", `${API}/exchange/matches`).routed).toBe(false);
  });

  test("US-DEV-01 issue 2676 the write of the reply is answered with its status and never reaches the API", async () => {
    const { context, ask } = writesContext();
    await applyScreenWrites(context, entry({ steps, reply }), API);
    const put = ask(0, "PUT", `${API}/exchange/match/offer-1/answer`);
    expect(put.routed).toBe(true);
    expect(put.sent.fulfilled?.status).toBe(409);
    expect(JSON.parse(String(put.sent.fulfilled?.body))).toEqual(reply.body);
    expect(put.sent.passed).toBeUndefined();
    expect(ask(0, "PUT", "http://localhost:4000/exchange/match/offer-1/answer").routed).toBe(false);
  });

  test("US-DEV-01 issue 2676 a screen with only a failing path registers its route only, and one with only a reply its route only", async () => {
    const failing = writesContext();
    await applyScreenWrites(failing.context, entry({ fail: "/exchange/matches" }), API);
    expect(failing.routes).toHaveLength(1);
    expect(failing.ask(0, "GET", `${API}/exchange/matches`).routed).toBe(true);
    const replying = writesContext();
    await applyScreenWrites(replying.context, entry({ steps, reply }), API);
    expect(replying.routes).toHaveLength(1);
    expect(replying.ask(0, "PUT", `${API}/exchange/match/offer-1/answer`).routed).toBe(true);
  });

  test("US-DEV-01 issue 2676 a screen with neither a failing path nor a reply registers nothing", async () => {
    const { routes, context } = writesContext();
    await applyScreenWrites(context, entry({}), API);
    expect(routes).toEqual([]);
  });
}
