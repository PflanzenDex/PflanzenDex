import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";
import { createDemoTokens } from "./demo-tokens";
import { demoReset } from "./demo-reset";
import { resetDemoData } from "../demo-data";

// US-ACC-07 through the API: the routes of the demo switch, the demo token, the reset to the seed and the refusals that
// keep the demo account in place. The database is real; the sign-in service is a stand-in that accepts `valid:<sub>`.
type TokenVerifier = NonNullable<AppOptions["reviewer"]>;
const signIn: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
const stranger = `demo-test-stranger-${randomUUID()}`;

let pool: Pool;
let admin: Pool;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
});
afterAll(async () => {
  // A cancelled deletion leaves its queued job behind; the job queue is shared, so this file removes its own.
  await admin.query(
    `delete from job where type = 'privacy.delete_account'
       and payload->>'accountId' in (select id::text from account where subject = $1)`,
    [stranger],
  );
  await admin.query("delete from account where subject = $1", [stranger]);
  await admin.end();
  await pool.end();
});

/** The server with the demo on; `now` is the clock of the reset window and of the demo tokens. */
async function demoServer(now: () => number, invitationOnly = false) {
  const tokens = await createDemoTokens(now);
  const reset = demoReset({ reset: () => resetDemoData(pool), now });
  const app = createApp({
    reviewer: signIn,
    pool,
    invitationOnly,
    demo: { tokens, reset },
  });
  return { app, tokens };
}

type Json = Record<string, unknown> & { error?: { code: string; text: string } };

async function call(
  app: ReturnType<typeof createApp>,
  method: string,
  path: string,
  bearer?: string,
  body?: unknown,
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (method !== "GET") headers["idempotency-key"] = randomUUID();
  if (bearer) headers["authorization"] = `Bearer ${bearer}`;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  // A refusal of the routing (404) answers plain text, not JSON.
  const parsed = text.startsWith("{") ? (JSON.parse(text) as Json) : {};
  return { status: res.status, headers: res.headers, body: parsed };
}

async function demoSession(app: ReturnType<typeof createApp>) {
  const res = await call(app, "POST", "/demo/session");
  expect(res.status).toBe(200);
  return res.body as unknown as { accessToken: string; profile: { sub: string } };
}

const demoSpecimenIds = async (token: string, app: ReturnType<typeof createApp>) =>
  ((await call(app, "GET", "/specimens", token)).body["specimens"] as { id: string }[]).map(
    (s) => s.id,
  );

describe("US-ACC-07 the demo switch on the routes", () => {
  it("US-ACC-07 has no demo route while the switch is off: both answer 404", async () => {
    const app = createApp({ reviewer: signIn, pool });
    expect((await call(app, "GET", "/demo")).status).toBe(404);
    expect((await call(app, "POST", "/demo/session")).status).toBe(404);
  });

  it("US-ACC-07 answers enabled, starts a demo session with the seed and admits it under invitation-only registration", async () => {
    const { app } = await demoServer(() => Date.now(), true);
    const info = await call(app, "GET", "/demo");
    expect(info).toMatchObject({ status: 200, body: { enabled: true } });
    const res = await call(app, "POST", "/demo/session");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const session = res.body as unknown as {
      accessToken: string;
      tokenType: string;
      profile: { sub: string; email: string; name: string };
    };
    expect(session.tokenType).toBe("Bearer");
    expect(session.profile).toMatchObject({
      sub: "demo-anna",
      email: "demo-anna@example.test",
      name: "Anna",
    });
    const account = await call(app, "GET", "/account", session.accessToken);
    expect(account.status).toBe(200);
    expect(await demoSpecimenIds(session.accessToken, app)).not.toHaveLength(0);
    // Invitation-only registration still refuses a stranger: only the demo account is admitted.
    expect((await call(app, "GET", "/account", `valid:${stranger}`)).status).toBe(403);
  }, 180_000);
});

describe("US-ACC-07 the demo token opens the demo account only", () => {
  it("US-ACC-07 reads none of another account's rows: a stranger sees no demo plant and a demo plant id is not found", async () => {
    const { app } = await demoServer(() => Date.now());
    const session = await demoSession(app);
    const demoIds = await demoSpecimenIds(session.accessToken, app);
    expect(demoIds.length).toBeGreaterThan(0);
    const strangerView = await call(app, "GET", "/specimens", `valid:${stranger}`);
    expect(strangerView.body["specimens"]).toEqual([]);
    const crossed = await call(app, "GET", `/specimens/${demoIds[0]}`, `valid:${stranger}`);
    expect(crossed.status).toBe(404);
  }, 180_000);

  it("US-ACC-07 refuses a missing or unreadable token with 401, also after a demo session was issued", async () => {
    const { app } = await demoServer(() => Date.now());
    await demoSession(app);
    expect((await call(app, "GET", "/account", "garbage.token.here")).status).toBe(401);
    expect((await call(app, "GET", "/account")).status).toBe(401);
  }, 180_000);
});

describe("US-ACC-07 deletion and sign out on all devices stay refused for the demo account", () => {
  it("US-ACC-07 refuses an account deletion request of the demo account with demo.not_available and changes nothing", async () => {
    const { app } = await demoServer(() => Date.now());
    const session = await demoSession(app);
    const res = await call(app, "POST", "/account/deletion", session.accessToken, {
      confirm: true,
    });
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe("demo.not_available");
    expect(res.body.error?.text).toBe(ERROR_TEXTS["demo.not_available"]);
    const state = await call(app, "GET", "/account/deletion", session.accessToken);
    expect(state.body).toEqual({ requested: false });
  }, 180_000);

  it("US-ACC-07 refuses sign out on all devices for the demo account with demo.not_available", async () => {
    const { app } = await demoServer(() => Date.now());
    const session = await demoSession(app);
    const res = await call(app, "POST", "/account/sessions/end", session.accessToken);
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe("demo.not_available");
  }, 180_000);

  it("US-ACC-07 keeps the deletion of an ordinary account working: the refusal is for the demo account only", async () => {
    const { app } = await demoServer(() => Date.now());
    const res = await call(app, "POST", "/account/deletion", `valid:${stranger}`, {
      confirm: true,
    });
    expect(res.status).toBe(200);
    await call(app, "DELETE", "/account/deletion", `valid:${stranger}`);
  }, 180_000);
});

describe("US-ACC-07 the reset returns the demo account to the seed", () => {
  it("US-ACC-07 restores the seed after a visitor deleted a plant, once the window has passed", async () => {
    let clock = Date.now();
    const { app } = await demoServer(() => clock);
    const first = await demoSession(app);
    const before = await demoSpecimenIds(first.accessToken, app);
    expect(before.length).toBeGreaterThan(0);
    await admin.query("delete from specimen where id = $1", [before[0]]);
    expect(await demoSpecimenIds(first.accessToken, app)).toHaveLength(before.length - 1);
    clock += 31_000;
    const second = await demoSession(app);
    expect(await demoSpecimenIds(second.accessToken, app)).toHaveLength(before.length);
  }, 300_000);

  it("US-ACC-07 does not reset again inside the window: the next entry starts on the current state", async () => {
    let clock = Date.now();
    const { app } = await demoServer(() => clock);
    const first = await demoSession(app);
    const before = await demoSpecimenIds(first.accessToken, app);
    await admin.query("delete from specimen where id = $1", [before[0]]);
    clock += 5_000;
    const second = await demoSession(app);
    expect(await demoSpecimenIds(second.accessToken, app)).toHaveLength(before.length - 1);
  }, 300_000);
});

describe("US-ACC-07 the demo subjects are the only ones the reset touches", () => {
  it("US-ACC-07 leaves an ordinary account and its rows as they are when the demo data is reset", async () => {
    const other = `demo-test-keep-${randomUUID()}`;
    const { app } = await demoServer(() => Date.now());
    await call(app, "GET", "/account", `valid:${other}`);
    await resetDemoData(pool);
    const kept = await admin.query<{ n: string }>(
      "select count(*) as n from account where subject = $1",
      [other],
    );
    expect(kept.rows[0]?.n).toBe("1");
    await admin.query("delete from account where subject = $1", [other]);
  }, 300_000);
});

describe("US-ACC-07 a demo session links to no other account", () => {
  it("US-ACC-07 makes no friend code and redeems no code of a real account: both are refused, and the real account gets no friend", async () => {
    const { app } = await demoServer(() => Date.now());
    const session = await demoSession(app);
    const own = await call(app, "POST", "/friends/invitations", session.accessToken);
    expect(own.status).toBe(403);
    expect(own.body.error?.code).toBe("demo.not_available");

    const real = `demo-test-real-${randomUUID()}`;
    await call(app, "GET", "/account", `valid:${real}`);
    const invite = await call(app, "POST", "/friends/invitations", `valid:${real}`);
    expect(invite.status).toBe(201);
    const code = invite.body["code"];
    expect(typeof code).toBe("string");
    const redeemed = await call(app, "POST", "/friends/requests", session.accessToken, { code });
    expect(redeemed.status).toBe(403);
    expect(redeemed.body.error?.code).toBe("demo.not_available");
    const friends = await call(app, "GET", "/friends", `valid:${real}`);
    expect(friends.body["friends"]).toEqual([]);
    await admin.query("delete from account where subject = $1", [real]);
  }, 180_000);

  it("US-ACC-07 registers with no invitation code under invitation-only registration, and ends no friendship", async () => {
    const { app } = await demoServer(() => Date.now(), true);
    const session = await demoSession(app);
    const registered = await call(app, "POST", "/registration/invitation", session.accessToken, {
      code: "NOT-A-CODE",
    });
    expect(registered.status).toBe(403);
    expect(registered.body.error?.code).toBe("demo.not_available");
    const ended = await call(app, "POST", `/friends/${randomUUID()}/end`, session.accessToken);
    expect(ended.status).toBe(403);
    expect(ended.body.error?.code).toBe("demo.not_available");
  }, 180_000);

  it("US-ACC-07 makes no offer and requests or answers no offer, match or swap of another account", async () => {
    const { app } = await demoServer(() => Date.now());
    const session = await demoSession(app);
    const id = randomUUID();
    const writes: [string, string, unknown?][] = [
      ["POST", "/offers", {}],
      ["POST", `/offers/${id}/request`],
      ["POST", `/exchange/match/${id}/yes`],
      ["PUT", `/exchange/match/${id}/answer`, { answer: "yes" }],
      ["POST", `/swaps/${id}/answer`, { decision: "accept" }],
    ];
    for (const [method, path, body] of writes) {
      const res = await call(app, method, path, session.accessToken, body);
      expect(res.status, `${method} ${path}`).toBe(403);
      expect(res.body.error?.code, `${method} ${path}`).toBe("demo.not_available");
    }
  }, 180_000);

  it("US-ACC-07 still reads its own synthetic friends, feed and the public exchange", async () => {
    const { app } = await demoServer(() => Date.now());
    const session = await demoSession(app);
    expect((await call(app, "GET", "/friends", session.accessToken)).status).toBe(200);
    const zone = "timeZone=Europe%2FBerlin";
    for (const path of [
      "/friends",
      "/friends/requests",
      `/offers?${zone}`,
      `/exchange/offers?${zone}`,
    ]) {
      const r = await call(app, "GET", path, session.accessToken);
      expect(r.status, `${path} ${JSON.stringify(r.body).slice(0, 200)}`).toBe(200);
    }
  }, 180_000);
});
