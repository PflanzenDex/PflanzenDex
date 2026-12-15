import {
  appError,
  isTimeZone,
  localToday,
  onboardingSetStyle,
  onboardingUndoStyleMany,
  unlockStates,
  type Dependencies,
  type KeeperStyleStore,
  type ManualUnlockStore,
  type Operation,
  type UnlockInput,
} from "@pflanzendex/core";
import type { Hono, MiddlewareHandler } from "hono";
import { body, errorBody, keyMissing, write, type AuthEnv, type Ctx } from "../../kernel";

/**
 * The keeper style (US-ONB-03, DM-ONB-01). `GET /onboarding/style` answers `{ style, chosen }`: `chosen` is false for an
 * account that never answered the question, so the web asks once after the first plant. `PUT /onboarding/style` with
 * `{ style, timeZone }` sets it through `onboarding.set_style` (P-03, with `Idempotency-Key`); skipping the question
 * sends `few`. It answers `{ style, chosenOn, opened }`: `opened` lists the functions a switch to `many` opened.
 * `POST /onboarding/style/undo` with `{ ids, timeZone }` takes exactly that switch back through
 * `onboarding.undo_style_many` (SG-FEED-03): `409 onboarding.style_not_many` while the style is not `many`. The style is
 * private (P-05): only the own account is read or written (P-04).
 */
export function styleRoutes(
  routes: Hono<AuthEnv>,
  auth: MiddlewareHandler,
  w: {
    readonly styles: KeeperStyleStore;
    readonly unlocks: ManualUnlockStore;
    readonly facts: (userId: string, timeZone: string) => Promise<UnlockInput>;
    readonly deps: Dependencies;
    readonly clock: () => Date;
  },
) {
  const setStyle = onboardingSetStyle({
    styles: w.styles,
    unlocks: w.unlocks,
    lockedFunctions: async (userId, timeZone) =>
      unlockStates({ ...(await w.facts(userId, timeZone)), style: "few" })
        .filter((s) => s.state === "locked")
        .map((s) => s.id),
  });
  const undoStyleMany = onboardingUndoStyleMany({ styles: w.styles, unlocks: w.unlocks });
  /** Runs a write of the style: the key is required, the zone gives `on`, today's date of the keeper (NFR-08). */
  const run = async <E, A>(c: Ctx, op: Operation<E, A>) => {
    if (!c.req.header("idempotency-key")) return keyMissing(c);
    const input = await body(c);
    if (!isTimeZone(input["timeZone"])) {
      const bad = appError("input.invalid", {
        details: [{ field: "timeZone", code: "input.invalid" }],
      });
      return c.json(errorBody(bad), 400);
    }
    return write(c, w.deps, op, {
      input: { ...input, on: localToday(w.clock(), input["timeZone"]) },
    });
  };
  routes.use("/onboarding/style", auth);
  routes.use("/onboarding/style/undo", auth);
  routes.get("/onboarding/style", async (c) => {
    const found = await w.styles.find(c.get("account").id);
    return c.json({ style: found?.style ?? "few", chosen: found !== null });
  });
  routes.put("/onboarding/style", (c) => run(c, setStyle));
  routes.post("/onboarding/style/undo", (c) => run(c, undoStyleMany));
}
