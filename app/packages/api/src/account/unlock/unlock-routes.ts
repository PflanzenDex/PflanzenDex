import {
  accountSwitchFeature,
  appError,
  isTimeZone,
  localToday,
  onboardingUnlockFunction,
  unlockState,
  unlockStates,
  UNLOCK_FUNCTIONS,
  type UnlockStatus,
} from "@pflanzendex/core";
import { IdempotencyPostgres } from "@pflanzendex/db";
import { Hono, type MiddlewareHandler } from "hono";
import type { Pool } from "pg";
import { hintRoutes } from "../hint";
import { styleRoutes } from "./style-routes";
import { unlockSources } from "./sources/unlock-sources";
import {
  body,
  errorBody,
  keyMissing,
  write,
  type AuthEnv,
  type Ctx,
  type FeatureAccess,
} from "../../kernel";

/** The parts of the app options the lock routes read. */
interface UnlockRouteOptions {
  readonly clock?: (() => Date) | undefined;
  /** Replaces the stored keeper style of the account (tests; DM-ONB-01, US-ONB-03). */
  readonly keeperStyle?: ((userId: string) => Promise<"few" | "many">) | undefined;
}

const badZone = (c: Ctx) =>
  c.json(
    errorBody(
      appError("input.invalid", { details: [{ field: "timeZone", code: "input.invalid" }] }),
    ),
    400,
  );

/**
 * The entry the web app and the AI client get: registry data plus the derived state, reason and way as data. `keeperSwitch`
 * names the keeper switch of the function (US-ONB-09); a function without one is core and has no switch.
 */
const entry = (s: UnlockStatus) => {
  const f = UNLOCK_FUNCTIONS.find((u) => u.id === s.id);
  return { ...s, epic: f?.epic, destination: f?.destination, keeperSwitch: f?.keeperSwitch };
};

type Facts = ReturnType<typeof unlockSources>["facts"];

/** Every function that may be announced with its derived lock state (`GET /onboarding/unlocks`, FR-ONB-03). */
const unlockListOf = (facts: Facts) => async (userId: string, timeZone: string) => ({
  functions: unlockStates(await facts(userId, timeZone))
    .filter((s) => s.state !== "switched_off")
    .map(entry),
});

/** The lock states as `GET /onboarding/unlocks` answers them, for the AI client (US-KI-12); derived, never stored. */
export function unlockListFor(pool: Pool, opt: UnlockRouteOptions & { features: FeatureAccess }) {
  return unlockListOf(
    unlockSources(pool, { features: opt.features, clock: opt.clock, style: opt.keeperStyle }).facts,
  );
}

/**
 * The keeper's switch of a feature outside the core purpose (US-ONB-09, P-03): `PUT /onboarding/switches/:feature` with body
 * `{ enabled, timeZone }`; the answer is the stored row. Not an AI write: the AI client reads the state and never changes it
 * (FR-KI-22).
 */
function switchRoute(
  routes: Hono<AuthEnv>,
  w: {
    readonly deps: { readonly idempotency: IdempotencyPostgres };
    readonly clock: () => Date;
    readonly switchFeature: ReturnType<typeof accountSwitchFeature>;
  },
) {
  routes.put("/onboarding/switches/:feature", async (c) => {
    if (!c.req.header("idempotency-key")) return keyMissing(c);
    const input = await body(c, ["enabled", "timeZone"]);
    if (!isTimeZone(input["timeZone"])) return badZone(c);
    return write(c, w.deps, w.switchFeature, {
      input: {
        feature: c.req.param("feature"),
        enabled: input["enabled"],
        on: localToday(w.clock(), input["timeZone"]),
      },
    });
  });
}

/**
 * Lock states of the keeper's functions (US-ONB-05, FR-ONB-01), derived on every request from the own data and never
 * stored. `GET /onboarding/unlocks?timeZone=` lists every function that may be announced; a function the operator switched
 * off is not in the list (FR-ONB-03). `GET /onboarding/unlocks/:id?timeZone=` answers one function: `200` while open,
 * `409 onboarding.locked` with the same reason and way as `data` while locked, `404 onboarding.unknown_function` for an
 * unknown or switched-off one. `POST /onboarding/unlocks/:id` ("Jetzt freischalten", body `{ timeZone }`) stores the
 * decision through `onboarding.unlock_function` (P-03, with `Idempotency-Key`). A lock is no permission: no other route
 * checks it (FR-ONB-04). Only the own account is touched (P-04).
 */
export function unlockRoutes(
  pool: Pool,
  auth: MiddlewareHandler,
  features: FeatureAccess,
  opt: UnlockRouteOptions,
): Hono<AuthEnv> {
  const clock = opt.clock ?? (() => new Date());
  const { unlocks, styles, switches, featureSet, facts, keeperOff, hints, hintContext } =
    unlockSources(pool, { features, clock: opt.clock, style: opt.keeperStyle });
  const unlock = onboardingUnlockFunction({ unlocks, features: featureSet, keeperOff });
  const switchFeature = accountSwitchFeature({ switches });
  const deps = { idempotency: new IdempotencyPostgres(pool) };

  const routes = new Hono<AuthEnv>();
  styleRoutes(routes, auth, { styles, unlocks, facts, deps, clock });
  hintRoutes(routes, auth, { hints, context: hintContext, deps, clock });
  routes.use("/onboarding/unlocks/*", auth);
  routes.use("/onboarding/switches/*", auth);
  routes.get("/onboarding/unlocks", async (c) => {
    const timeZone = c.req.query("timeZone");
    if (!isTimeZone(timeZone)) return badZone(c);
    return c.json(await unlockListOf(facts)(c.get("account").id, timeZone));
  });
  routes.get("/onboarding/unlocks/:id", async (c) => {
    const timeZone = c.req.query("timeZone");
    if (!isTimeZone(timeZone)) return badZone(c);
    const found = unlockState(c.req.param("id"), await facts(c.get("account").id, timeZone));
    if (!found.ok || found.value.state === "switched_off") {
      const gone = appError("onboarding.unknown_function", { data: { id: c.req.param("id") } });
      return c.json(errorBody(found.ok ? gone : found.error), 404);
    }
    if (found.value.state === "locked") {
      return c.json(errorBody(appError("onboarding.locked", { data: entry(found.value) })), 409);
    }
    if (found.value.state === "keeper_off") {
      return c.json(
        errorBody(appError("onboarding.keeper_off", { data: entry(found.value) })),
        409,
      );
    }
    return c.json(entry(found.value));
  });
  routes.post("/onboarding/unlocks/:id", async (c) => {
    if (!c.req.header("idempotency-key")) return keyMissing(c);
    const timeZone = (await body(c, ["timeZone"]))["timeZone"];
    if (!isTimeZone(timeZone)) return badZone(c);
    return write(c, deps, unlock, {
      input: { id: c.req.param("id"), on: localToday(clock(), timeZone) },
    });
  });
  switchRoute(routes, { deps, clock, switchFeature });
  return routes;
}
