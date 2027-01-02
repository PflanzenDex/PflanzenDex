import { randomBytes } from "node:crypto";
import {
  invitationCreate,
  invitationRestore,
  invitationWithdraw,
  operatorCostClear,
  operatorCostSet,
  operatorInvitations,
  operatorIntroduction,
  operatorOverview,
  registrationSetMode,
} from "@pflanzendex/core";
import { AccessPostgres, IdempotencyPostgres, IntroductionPostgres } from "@pflanzendex/db";
import { Hono } from "hono";
import type { Pool } from "pg";
import { body, errorBody, statusFor, write, type AuthEnv } from "../kernel";

/** Paths the sign-in guard (bearer token) must cover. */
export const OPERATOR_PATHS = ["/operator"] as const;

/**
 * The operator area (US-ACC-05), for the operator only: the operations check the role, the database checks it again
 * (P-04). It shows counts and invitation states, never content of an account (P-05).
 * - GET /operator/overview: accounts, active accounts, monthly cost figure and cost per user (or why it is unknown,
 *   P-08), mode, invitations
 * - GET /operator/introduction: the figures of the introduction against the targets (US-ONB-08): counts and one
 *   median from creation instants, unknown below a minimum of accounts, never an account
 * - PUT /operator/cost `{ amountCents, currency, month }`: the real hosting cost of one month (NFR-16)
 * - POST /operator/cost/clear: removes the figure and answers it, so the screen can put it back (issue 2066)
 * - PUT /operator/registration `{ invitationOnly }`: registration with or without invitation code
 * - POST /operator/invitations `{ validForDays? }`: 201 with the code, shown this once
 * - GET /operator/invitations?offset&limit: one page of the invitations, newest first, with the total (issue 1613)
 * - POST /operator/invitations/:id/withdraw and /restore: withdraw an open code, take it back within 8 s (Q-162)
 */
export function operatorRoutes(pool: Pool, clock: () => Date = () => new Date()): Hono<AuthEnv> {
  const access = new AccessPostgres(pool);
  const deps = { idempotency: new IdempotencyPostgres(pool) };
  const create = invitationCreate({ access, random: (n) => randomBytes(n), now: clock });
  const setMode = registrationSetMode({ access });
  const setCost = operatorCostSet({ access, now: clock });
  const clearCost = operatorCostClear({ access });
  const withdraw = invitationWithdraw({ access });
  const restore = invitationRestore({ access });
  const routes = new Hono<AuthEnv>();
  routes.get("/operator/overview", async (c) => {
    const r = await operatorOverview({ access }, c.get("account").id);
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  const introduction = new IntroductionPostgres(pool);
  routes.get("/operator/introduction", async (c) => {
    const r = await operatorIntroduction({ access, store: introduction }, c.get("account").id);
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.put("/operator/registration", async (c) =>
    write(c, deps, setMode, { input: await body(c, setMode) }),
  );
  routes.put("/operator/cost", async (c) =>
    write(c, deps, setCost, { input: await body(c, setCost) }),
  );
  routes.post("/operator/cost/clear", async (c) => {
    await body(c, []);
    return write(c, deps, clearCost, { input: {} });
  });
  routes.get("/operator/invitations", async (c) => {
    const r = await operatorInvitations({ access }, c.get("account").id, {
      offset: queryNumber(c.req.query("offset")),
      limit: queryNumber(c.req.query("limit")),
    });
    return r.ok ? c.json(r.value) : c.json(errorBody(r.error), statusFor(r.error));
  });
  routes.post("/operator/invitations/:id/withdraw", async (c) =>
    write(c, deps, withdraw, {
      input: await body(c, [], { server: { id: c.req.param("id") } }),
    }),
  );
  routes.post("/operator/invitations/:id/restore", async (c) =>
    write(c, deps, restore, {
      input: await body(c, [], { server: { id: c.req.param("id") } }),
    }),
  );
  routes.post("/operator/invitations", async (c) => {
    const response = await write(c, deps, create, {
      input: await body(c, create),
      success: 201,
    });
    response.headers.set("cache-control", "no-store");
    return response;
  });
  return routes;
}

/** A query value as a number when it is one; anything else goes on as text and fails the bounds check (input.invalid). */
function queryNumber(value: string | undefined): unknown {
  if (value === undefined) return undefined;
  return /^\d+$/.test(value) ? Number(value) : value;
}
