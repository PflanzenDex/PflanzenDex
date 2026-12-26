import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, openFixturePool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";
import { REDEEM_LIMIT } from "../kernel";

// US-ACC-05 over HTTP with real PostgreSQL (`make db-up`). The mode "invitation only" is forced per app instance
// (`invitationOnly`), never switched in the shared database: other test files sign in new subjects in parallel.
let pool: Pool;
let admin: Pool; // superuser fixture pool: setup, cleanup and cross-tenant observation (QG-D1)
const [subOperator, subKeeper, subReviewer] = ["operator", "keeper", "reviewer"].map(
  (n) => `acc05-${n}-${randomUUID()}`,
) as [string, string, string];
const fresh = () => `acc05-new-${randomUUID()}`;
const extra: string[] = [];
const verifier: NonNullable<AppOptions["reviewer"]> = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
type Reply = { status: number; body: Record<string, any>; headers?: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
let open: ReturnType<typeof createApp>;
let closed: ReturnType<typeof createApp>;

async function call(
  app: ReturnType<typeof createApp>,
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
  key: string = randomUUID(),
): Promise<Reply> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "idempotency-key": key,
  };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Reply["body"], headers: res.headers };
}
const newCode = async (days?: number) => {
  const r = await call(
    open,
    subOperator,
    "POST",
    "/operator/invitations",
    days ? { validForDays: days } : {},
  );
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body["code"] as string;
};

const clearCost = () =>
  admin.query("update operator_cost set amount_cents = null, currency = null, month = null");

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  await clearCost();
  open = createApp({ reviewer: verifier, pool });
  closed = createApp({ reviewer: verifier, pool, invitationOnly: true });
  for (const sub of [subOperator, subKeeper, subReviewer]) await call(open, sub, "GET", "/account");
  for (const [sub, role] of [
    [subOperator, "operator"],
    [subReviewer, "reviewer"],
  ] as const)
    await admin.query(
      "insert into account_role (account, role) select id, $2 from account where subject = $1",
      [sub, role],
    );
});
afterAll(async () => {
  await clearCost();
  await admin.query(
    "delete from invitation where created_by in (select id from account where subject = any($1))",
    [[subOperator]],
  );
  await admin.query("delete from account where subject = any($1)", [
    [subOperator, subKeeper, subReviewer, ...extra],
  ]);
  await pool.end();
  await admin.end();
});

describe("US-ACC-05 · registration only with a valid invitation code", () => {
  it("US-ACC-05 a new subject gets 403 invitation.required, and no account is created", async () => {
    const sub = fresh();
    extra.push(sub);
    const r = await call(closed, sub, "GET", "/account");
    expect(r.status).toBe(403);
    expect(r.body["error"]).toMatchObject({ code: "invitation.required" });
    expect(typeof r.body["error"]["text"]).toBe("string");
    const n = await admin.query("select count(*)::int as n from account where subject = $1", [sub]);
    expect(n.rows[0].n).toBe(0);
  });

  it("US-ACC-05 every other protected path says the same for a subject without account", async () => {
    const sub = fresh();
    extra.push(sub);
    for (const path of ["/species", "/account/profile", "/review"]) {
      const r = await call(closed, sub, "GET", path);
      expect([path, r.status, r.body["error"].code]).toEqual([path, 403, "invitation.required"]);
    }
  });

  it("US-ACC-05 an existing account signs in as before while the mode is on", async () => {
    expect((await call(closed, subKeeper, "GET", "/account")).status).toBe(200);
  });

  it("US-ACC-05 a valid code registers the subject; afterwards sign-in works and the code is used up", async () => {
    const code = await newCode();
    const sub = fresh();
    extra.push(sub);
    const done = await call(closed, sub, "POST", "/registration/invitation", { code });
    expect(done).toMatchObject({ status: 200, body: { registered: true } });
    expect((await call(closed, sub, "GET", "/account")).status).toBe(200);
    const other = fresh();
    extra.push(other);
    const again = await call(closed, other, "POST", "/registration/invitation", { code });
    expect(again.status).toBe(403);
    expect(again.body["error"].code).toBe("invitation.invalid");
    expect((await call(closed, other, "GET", "/account")).status).toBe(403);
  });

  it("US-ACC-05 unknown, used and malformed codes are answered identically (no oracle)", async () => {
    const used = await newCode();
    const first = fresh();
    extra.push(first);
    await call(closed, first, "POST", "/registration/invitation", { code: used });
    const sub = fresh();
    extra.push(sub);
    const answers = [];
    for (const code of [used, "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA", "nonsense", "", 42, null]) {
      const r = await call(closed, sub, "POST", "/registration/invitation", { code });
      answers.push(JSON.stringify([r.status, r.body]));
    }
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toContain("invitation.invalid");
  });

  it("US-ACC-05 an expired code is answered like an unknown one", async () => {
    const code = (await newCode()).replaceAll("-", "");
    await admin.query(
      "update invitation set created_at = now() - interval '2 days', expires_at = now() - interval '1 day' where code_hash = sha256(convert_to($1, 'UTF8'))",
      [code],
    );
    const sub = fresh();
    extra.push(sub);
    const r = await call(closed, sub, "POST", "/registration/invitation", { code });
    expect([r.status, r.body["error"].code]).toEqual([403, "invitation.invalid"]);
  });

  it("US-ACC-05 registering needs a signed-in identity (token), not an account", async () => {
    expect(
      (await call(closed, null, "POST", "/registration/invitation", { code: "x" })).status,
    ).toBe(401);
  });

  it("US-ACC-05 the same call twice with an existing account uses up no second code", async () => {
    const [a, b] = [await newCode(), await newCode()];
    const sub = fresh();
    extra.push(sub);
    expect(
      (await call(closed, sub, "POST", "/registration/invitation", { code: a })).body["registered"],
    ).toBe(true);
    expect(
      (await call(closed, sub, "POST", "/registration/invitation", { code: b })).body["registered"],
    ).toBe(false);
    const third = fresh();
    extra.push(third);
    expect(
      (await call(closed, third, "POST", "/registration/invitation", { code: b })).status,
    ).toBe(200);
  });
});

describe("US-ACC-05 · the registration mode for the sign-up page (public, read only, issue 2765)", () => {
  const mode = (app: ReturnType<typeof createApp>, origin?: string) =>
    app.request("/registration/mode", origin ? { headers: { origin } } : {});

  it("US-ACC-05 answers the stored mode with no bearer token: false while the shared database is open", async () => {
    const r = await mode(open);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ invitationOnly: false });
  });

  it("US-ACC-05 answers true while the mode is on for this app instance", async () => {
    const r = await mode(closed);
    expect(await r.json()).toEqual({ invitationOnly: true });
  });

  it("US-ACC-05 the answer holds only the flag: no subject, account or code", async () => {
    const r = await mode(closed);
    expect(Object.keys((await r.json()) as object)).toEqual(["invitationOnly"]);
  });

  it("US-ACC-05 the sign-up page's origin may read it: CORS wildcard and a 30-second public cache, also with the web origin set", async () => {
    const withWebOrigin = createApp({
      reviewer: verifier,
      pool,
      webOrigin: "http://localhost:5173",
      invitationOnly: true,
    });
    for (const origin of ["http://localhost:18081", "http://localhost:5173"]) {
      const r = await mode(withWebOrigin, origin);
      expect(r.status).toBe(200);
      expect(r.headers.get("access-control-allow-origin")).toBe("*");
      expect(r.headers.get("cache-control")).toBe("public, max-age=30");
    }
  });

  it("US-ACC-05 a failed read answers the app's error without the public cache rule or the wildcard", async () => {
    const down = createApp({
      reviewer: verifier,
      pool: { connect: () => Promise.reject(new Error("database down")) } as unknown as Pool,
    });
    const r = await mode(down);
    expect(r.status).toBeGreaterThanOrEqual(500);
    expect(r.headers.get("cache-control")).toBeNull();
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("US-ACC-05 · the operator area (role checked in the operation and in the database)", () => {
  it("US-ACC-05 GET /account tells only the caller whether they are the operator", async () => {
    expect((await call(open, subOperator, "GET", "/account")).body["operator"]).toBe(true);
    expect((await call(open, subReviewer, "GET", "/account")).body["operator"]).toBe(false);
    expect((await call(open, subKeeper, "GET", "/account")).body["operator"]).toBe(false);
  });

  it.each([
    ["GET", "/operator/overview"],
    ["GET", "/operator/introduction"],
    ["PUT", "/operator/registration"],
    ["POST", "/operator/invitations"],
  ])("US-ACC-05 %s %s without token: 401", async (method, path) => {
    expect((await call(open, null, method, path, method === "GET" ? undefined : {})).status).toBe(
      401,
    );
  });

  it.each([
    ["GET", "/operator/overview", undefined],
    ["GET", "/operator/introduction", undefined],
    ["PUT", "/operator/registration", { invitationOnly: false }],
    ["POST", "/operator/invitations", {}],
  ])(
    "US-ACC-05 %s %s: a plant keeper and a reviewer get 403 access.denied",
    async (method, path, body) => {
      for (const sub of [subKeeper, subReviewer]) {
        const r = await call(open, sub, method, path, body);
        expect([sub === subKeeper, r.status, r.body["error"].code]).toEqual([
          sub === subKeeper,
          403,
          "access.denied",
        ]);
      }
    },
  );

  it("US-ACC-05 the operator creates a code that is shown once, and lists invitations without codes", async () => {
    const created = await call(open, subOperator, "POST", "/operator/invitations", {
      validForDays: 3,
    });
    expect(created.status).toBe(201);
    expect(created.body["code"]).toHaveLength(29);
    const ms = Date.parse(created.body["expiresAt"]) - Date.now();
    expect(ms).toBeGreaterThan(2.9 * 86_400_000);
    expect(ms).toBeLessThan(3.1 * 86_400_000);
    const overview = await call(open, subOperator, "GET", "/operator/overview");
    expect(overview.status).toBe(200);
    expect(JSON.stringify(overview.body)).not.toContain(created.body["code"].replaceAll("-", ""));
    expect(
      overview.body["invitations"].some((i: { id: string }) => i.id === created.body["id"]),
    ).toBe(true);
  });

  it("US-ACC-05 the idempotency table never holds the plain code; a repeat with the same key creates another code", async () => {
    const key = randomUUID();
    const a = await call(open, subOperator, "POST", "/operator/invitations", {}, key);
    const b = await call(open, subOperator, "POST", "/operator/invitations", {}, key);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.body["code"]).not.toBe(a.body["code"]);
    for (const code of [a.body["code"], b.body["code"]] as string[]) {
      const leaked = await admin.query(
        "select count(*)::int as n from idempotency where result::text ilike any($1) or fingerprint ilike any($1)",
        [[`%${code}%`, `%${code.replaceAll("-", "")}%`]],
      );
      expect(leaked.rows[0].n).toBe(0);
    }
    const kept = await admin.query(
      "select count(*)::int as n from idempotency where operation = 'invitation.create' and key = $1",
      [key],
    );
    expect(kept.rows[0].n).toBe(0);
    // both codes work, once each
    for (const code of [a.body["code"], b.body["code"]] as string[]) {
      const sub = fresh();
      extra.push(sub);
      expect((await call(closed, sub, "POST", "/registration/invitation", { code })).status).toBe(
        200,
      );
    }
  });

  it("US-ACC-05 refuses a validity outside 1 to 30 days with input.invalid", async () => {
    const r = await call(open, subOperator, "POST", "/operator/invitations", { validForDays: 99 });
    expect([r.status, r.body["error"].code]).toEqual([400, "input.invalid"]);
  });

  it("US-ONB-08 the operator reads the figures of the introduction: counts and figures against the targets, no account", async () => {
    const r = await call(open, subOperator, "GET", "/operator/introduction");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      windowDays: 90,
      settleDays: 7,
      steps: { value: 2, targetMet: true },
    });
    expect(Object.keys(r.body).sort()).toEqual([
      "accounts",
      "medianSecondsToFirstPlant",
      "minAccounts",
      "settleDays",
      "steps",
      "windowDays",
      "withoutPlantPercent",
    ]);
  });

  it("US-ACC-05 the overview: accounts, active users, cost per user unknown without a figure, no content", async () => {
    const r = await call(open, subOperator, "GET", "/operator/overview");
    expect(r.body).toMatchObject({
      cost: null,
      costPerUser: { known: false, reason: "no_figure" },
      activeWindowDays: 30,
      invitationOnly: false,
    });
    expect(r.body["accounts"]).toBeGreaterThanOrEqual(3);
    expect(r.body["activeAccounts"]).toBeGreaterThanOrEqual(3);
    expect(Object.keys(r.body).sort()).toEqual(
      [
        "accounts",
        "activeAccounts",
        "activeWindowDays",
        "cost",
        "costPerUser",
        "invitationOnly",
        "invitationTotal",
        "invitations",
      ].sort(),
    );
    const text = JSON.stringify(r.body);
    for (const sub of [subOperator, subKeeper, subReviewer]) expect(text).not.toContain(sub);
    expect(text).not.toContain("@example.test");
  });

  it("US-ACC-05 PUT /operator/cost: the operator enters the monthly figure; the overview divides it by the active users", async () => {
    const figure = { amountCents: 12345, currency: "EUR", month: "2026-09" };
    const put = await call(open, subOperator, "PUT", "/operator/cost", figure);
    expect([put.status, put.body]).toEqual([200, figure]);
    const r = await call(open, subOperator, "GET", "/operator/overview");
    const active = r.body["activeAccounts"] as number;
    expect(active).toBeGreaterThan(0);
    expect(r.body["cost"]).toEqual(figure);
    expect(r.body["costPerUser"]).toEqual({
      known: true,
      amountCents: Math.floor((2 * 12345 + active) / (2 * active)),
      currency: "EUR",
      month: "2026-09",
      source: "manual",
    });
  });

  it.each([
    ["keeper", "keeper"],
    ["reviewer", "reviewer"],
  ])(
    "US-ACC-05 PUT /operator/cost by a %s: 403 access.denied, the figure stays",
    async (_, who) => {
      const sub = who === "keeper" ? subKeeper : subReviewer;
      const before = (await call(open, subOperator, "GET", "/operator/overview")).body["cost"];
      const r = await call(open, sub, "PUT", "/operator/cost", {
        amountCents: 1,
        currency: "EUR",
        month: "2026-09",
      });
      expect([r.status, r.body["error"].code]).toEqual([403, "access.denied"]);
      expect((await call(open, subOperator, "GET", "/operator/overview")).body["cost"]).toEqual(
        before,
      );
    },
  );

  it("US-ACC-05 PUT /operator/cost refuses a future month (400 operator_cost.month_in_future) and bad input (400)", async () => {
    const r = await call(open, subOperator, "PUT", "/operator/cost", {
      amountCents: 1,
      currency: "EUR",
      month: "2999-01",
    });
    expect([r.status, r.body["error"].code]).toEqual([400, "operator_cost.month_in_future"]);
    const bad = await call(open, subOperator, "PUT", "/operator/cost", {
      amountCents: -5,
      currency: "EUR",
      month: "2026-09",
    });
    expect([bad.status, bad.body["error"].code]).toEqual([400, "input.invalid"]);
    expect(await call(open, null, "PUT", "/operator/cost", {})).toMatchObject({ status: 401 });
  });

  it("US-ACC-05 the mode route validates its input", async () => {
    const r = await call(open, subOperator, "PUT", "/operator/registration", {
      invitationOnly: "yes",
    });
    expect([r.status, r.body["error"].code]).toEqual([400, "input.invalid"]);
  });

  it("US-ACC-05 switching to the current value (off) works and is reported back, with no call to the sign-in service (issue 2765)", async () => {
    const r = await call(open, subOperator, "PUT", "/operator/registration", {
      invitationOnly: false,
    });
    expect(r).toMatchObject({ status: 200, body: { invitationOnly: false } });
  });

  it("US-ACC-05 POST /operator/invitations sets Cache-Control: no-store to prevent the code from being cached", async () => {
    const r = await call(open, subOperator, "POST", "/operator/invitations", {});
    expect(r.status).toBe(201);
    expect(r.headers?.get("cache-control")).toBe("no-store");
  });
});

describe("US-ACC-05 · redeeming a code is limited per subject and address (issue 305)", () => {
  const WRONG = "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA";
  const RATE_LIMITED =
    "Zu viele Versuche in kurzer Zeit. Warte eine Minute und versuche es dann erneut.";
  // The clock is injected, so the window passes without waiting; the numbers are REDEEM_LIMIT (starting values).
  const limited = (clock: { t: number }) =>
    createApp({
      reviewer: verifier,
      pool,
      invitationOnly: true,
      redeemLimit: { ...REDEEM_LIMIT, now: () => clock.t },
    });
  const redeem = async (
    app: ReturnType<typeof createApp>,
    token: string,
    code: unknown,
    forwardedFor?: string,
  ): Promise<Reply> => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    headers["authorization"] = `Bearer ${token}`;
    if (forwardedFor) headers["x-forwarded-for"] = forwardedFor;
    const res = await app.request("/registration/invitation", {
      method: "POST",
      headers,
      body: JSON.stringify({ code }),
    });
    return { status: res.status, body: (await res.json()) as Reply["body"], headers: res.headers };
  };

  it("US-ACC-05 after five attempts the sixth is refused with 429 and does not use up the code", async () => {
    const clock = { t: 0 };
    const app = limited(clock);
    const code = await newCode();
    const sub = fresh();
    extra.push(sub);
    for (let i = 0; i < 5; i++)
      expect((await redeem(app, `valid:${sub}`, WRONG)).body["error"].code).toBe(
        "invitation.invalid",
      );
    clock.t = 15_000;
    const refused = await redeem(app, `valid:${sub}`, code);
    expect(refused.status).toBe(429);
    expect(refused.headers?.get("retry-after")).toBe("45");
    expect(refused.body).toEqual({ error: { code: "request.rate_limited", text: RATE_LIMITED } });
    clock.t = 60_000;
    expect(await redeem(app, `valid:${sub}`, code)).toMatchObject({
      status: 200,
      body: { registered: true },
    });
  });

  it("US-ACC-05 a forged token answers 401 and uses up no attempt of its address", async () => {
    const clock = { t: 0 };
    const app = limited(clock);
    for (let i = 0; i < 30; i++)
      expect((await redeem(app, "forged:someone", WRONG, "10.1.1.1")).status).toBe(401);
    for (let i = 0; i < 20; i++) {
      const sub = fresh();
      extra.push(sub);
      expect((await redeem(app, `valid:${sub}`, WRONG, "10.1.1.1")).status).toBe(403);
    }
    const last = fresh();
    extra.push(last);
    expect((await redeem(app, `valid:${last}`, WRONG, "10.1.1.1")).status).toBe(429);
  });

  it("US-ACC-05 without the limit option nothing is limited", async () => {
    const free = createApp({ reviewer: verifier, pool, invitationOnly: true });
    const sub = fresh();
    extra.push(sub);
    for (let i = 0; i < 8; i++)
      expect((await redeem(free, `valid:${sub}`, WRONG)).body["error"].code).toBe(
        "invitation.invalid",
      );
  });
});

describe("US-ACC-05 · withdrawing, restoring, paging and the cost clear over HTTP (Q-162, issues 1613 and 2066)", () => {
  const UNKNOWN_CODE = "2".repeat(24);
  const issueCode = async () => {
    const r = await call(open, subOperator, "POST", "/operator/invitations", {});
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return { id: r.body["id"] as string, code: r.body["code"] as string };
  };
  const withdrawOne = (id: string) =>
    call(open, subOperator, "POST", `/operator/invitations/${id}/withdraw`, {});
  const restoreOne = (id: string) =>
    call(open, subOperator, "POST", `/operator/invitations/${id}/restore`, {});

  it("US-ACC-05 POST /operator/invitations/:id/withdraw: a withdrawn code registers nobody and is answered like an unknown code", async () => {
    const { id, code } = await issueCode();
    const r = await withdrawOne(id);
    expect([r.status, r.body]).toEqual([200, { id, status: "withdrawn" }]);
    const sub = fresh();
    extra.push(sub);
    const withdrawn = await call(closed, sub, "POST", "/registration/invitation", { code });
    const unknown = await call(closed, sub, "POST", "/registration/invitation", {
      code: UNKNOWN_CODE,
    });
    expect([withdrawn.status, withdrawn.body["error"].code]).toEqual([403, "invitation.invalid"]);
    expect([unknown.status, unknown.body["error"].code]).toEqual([
      withdrawn.status,
      withdrawn.body["error"].code,
    ]);
  });

  it("US-ACC-05 withdrawing twice answers 409 invitation.not_open, an unknown id 404 invitation.not_found", async () => {
    const { id } = await issueCode();
    await withdrawOne(id);
    const twice = await withdrawOne(id);
    expect([twice.status, twice.body["error"].code]).toEqual([409, "invitation.not_open"]);
    const unknown = await withdrawOne(randomUUID());
    expect([unknown.status, unknown.body["error"].code]).toEqual([404, "invitation.not_found"]);
  });

  it("US-ACC-05 POST restore within the undo time answers 200 and the code works again; later 409 invitation.undo_expired", async () => {
    const { id } = await issueCode();
    await withdrawOne(id);
    const back = await restoreOne(id);
    expect([back.status, back.body]).toEqual([200, { id, status: "open" }]);
    await withdrawOne(id);
    await admin.query(
      "update invitation set withdrawn_at = now() - interval '9 seconds' where id = $1",
      [id],
    );
    const late = await restoreOne(id);
    expect([late.status, late.body["error"].code]).toEqual([409, "invitation.undo_expired"]);
  });

  it("US-ACC-05 a keeper and a reviewer may not withdraw, restore or page the invitations (403 access.denied)", async () => {
    const { id } = await issueCode();
    for (const sub of [subKeeper, subReviewer]) {
      const w = await call(open, sub, "POST", `/operator/invitations/${id}/withdraw`, {});
      const p = await call(open, sub, "GET", "/operator/invitations");
      expect([w.status, w.body["error"].code]).toEqual([403, "access.denied"]);
      expect([p.status, p.body["error"].code]).toEqual([403, "access.denied"]);
    }
  });

  it("US-ACC-05 GET /operator/invitations pages through the invitations: limit and offset, the total, no codes", async () => {
    for (let i = 0; i < 3; i += 1) await issueCode();
    const page = await call(open, subOperator, "GET", "/operator/invitations?offset=0&limit=2");
    expect(page.status).toBe(200);
    expect(page.body["invitations"]).toHaveLength(2);
    expect(page.body["total"]).toBeGreaterThanOrEqual(3);
    expect([page.body["offset"], page.body["limit"]]).toEqual([0, 2]);
    expect(JSON.stringify(page.body)).not.toContain('"code"');
    const dflt = await call(open, subOperator, "GET", "/operator/invitations");
    expect(dflt.body["limit"]).toBe(20);
  });

  it("US-ACC-05 a page above 100, a negative offset or a text instead of a number answers 400 input.invalid", async () => {
    for (const q of ["limit=101", "offset=-1", "limit=abc"]) {
      const r = await call(open, subOperator, "GET", `/operator/invitations?${q}`);
      expect([q, r.status, r.body["error"].code]).toEqual([q, 400, "input.invalid"]);
    }
  });

  it("US-ACC-05 POST /operator/cost/clear removes the figure and answers it; the undo puts it back; with none 409 operator_cost.not_set", async () => {
    const figure = { amountCents: 2500, currency: "EUR", month: "2026-09" };
    await call(open, subOperator, "PUT", "/operator/cost", figure);
    const cleared = await call(open, subOperator, "POST", "/operator/cost/clear", {});
    expect([cleared.status, cleared.body]).toEqual([200, figure]);
    const overview = await call(open, subOperator, "GET", "/operator/overview");
    expect(overview.body["cost"]).toBeNull();
    const again = await call(open, subOperator, "POST", "/operator/cost/clear", {});
    expect([again.status, again.body["error"].code]).toEqual([409, "operator_cost.not_set"]);
    const undo = await call(open, subOperator, "PUT", "/operator/cost", cleared.body);
    expect([undo.status, undo.body]).toEqual([200, figure]);
  });

  it("US-ACC-05 a reviewer may not clear the monthly cost (403 access.denied) and the figure stays", async () => {
    const figure = { amountCents: 2500, currency: "EUR", month: "2026-09" };
    await call(open, subOperator, "PUT", "/operator/cost", figure);
    const r = await call(open, subReviewer, "POST", "/operator/cost/clear", {});
    expect([r.status, r.body["error"].code]).toEqual([403, "access.denied"]);
    const overview = await call(open, subOperator, "GET", "/operator/overview");
    expect(overview.body["cost"]).toEqual(figure);
    await call(open, subOperator, "POST", "/operator/cost/clear", {});
  });
});
