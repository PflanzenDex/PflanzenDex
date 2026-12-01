import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { REDEEM_LIMIT } from "../../kernel";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;
type Reply = { status: number; body: Record<string, any>; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any

// US-SOZ-01 invitation link (IL-9, IL-12 to IL-16): what the API does with a code from a link, against real PostgreSQL.
// The clock of the limit is injected, so a minute passes without waiting; the numbers are `REDEEM_LIMIT` (starting values).
const run = randomUUID();
const subjects: string[] = [];
const names: Record<string, string> = {};
/** A new signed-in person with an account and a display name (the account is created by the first read). */
const fresh = async (name: string) => {
  const sub = `il-${run}-${subjects.length}`;
  subjects.push(sub);
  names[sub] = name;
  await app.request("/account", { headers: { authorization: `Bearer valid:${sub}` } });
  return sub;
};
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: names[sub] ?? "Test", email_verified: true }
    : null;
};

let pool: Pool;
let admin: Pool;
const clock = { t: 0 };
let app: ReturnType<typeof createApp>;
let free: ReturnType<typeof createApp>;

async function call(
  target: ReturnType<typeof createApp>,
  token: string | null,
  path: string,
  body: unknown,
  address?: string,
): Promise<Reply> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "idempotency-key": randomUUID(),
  };
  if (token) headers["authorization"] = `Bearer ${token}`;
  if (address) headers["x-forwarded-for"] = address;
  const res = await target.request(path, { method: "POST", headers, body: JSON.stringify(body) });
  return {
    status: res.status,
    body: (await res.json()) as Reply["body"],
    headers: res.headers,
  };
}
const invite = async (sub: string) =>
  (await call(app, `valid:${sub}`, "/friends/invitations", {})).body["code"] as string;
const redeem = (sub: string, code: string, address?: string, target = app) =>
  call(target, `valid:${sub}`, "/friends/requests", { code }, address);
const UNKNOWN = "0000-0000-0000-0000-0000-0000";
const RATE_LIMITED =
  "Zu viele Versuche in kurzer Zeit. Warte eine Minute und versuche es dann erneut.";

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool, redeemLimit: { ...REDEEM_LIMIT, now: () => clock.t } });
  free = createApp({ reviewer, pool });
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [subjects]);
  await pool.end();
  await admin.end();
});
afterEach(() => {
  vi.restoreAllMocks();
  clock.t += 10 * 60_000; // every test starts in a fresh window
});

describe("US-SOZ-01 IL-12 IL-13 IL-14 refusals of a link or a typed code", () => {
  it("US-SOZ-01 IL-12 an unknown, a malformed, a used and an expired code are refused with their own code and name no person", async () => {
    const anna = await fresh("Anna");
    const ben = await fresh("Ben");
    const cleo = await fresh("Cleo");
    const used = await invite(anna);
    await redeem(ben, used);
    const expired = await invite(anna);
    await admin.query(
      "update friend_code set created_at = now() - interval '8 days', expires_at = now() - interval '1 day' where code_hash = sha256(convert_to($1, 'UTF8'))",
      [expired.replaceAll("-", "")],
    );
    const refusals = [
      { reply: await redeem(cleo, UNKNOWN), status: 404, code: "friend.unknown_code" },
      { reply: await redeem(cleo, "hello"), status: 404, code: "friend.unknown_code" },
      { reply: await redeem(cleo, used), status: 409, code: "friend.code_used" },
      { reply: await redeem(cleo, expired), status: 409, code: "friend.code_expired" },
    ];
    for (const { reply, status, code } of refusals) {
      expect(reply.status).toBe(status);
      expect(Object.keys(reply.body)).toEqual(["error"]);
      expect(Object.keys(reply.body["error"]).sort()).toEqual(["code", "text"]);
      expect(reply.body["error"]["code"]).toBe(code);
      // Neither the code nor a name of the inviter or of the other person is in the answer (P-05).
      expect(JSON.stringify(reply.body)).not.toMatch(/Anna|Ben|Cleo/);
    }
  });

  it("US-SOZ-01 IL-13 an own link is refused with 409 friend.own_code and the code stays unused", async () => {
    const anna = await fresh("Anna");
    const ben = await fresh("Ben");
    const code = await invite(anna);
    expect(await redeem(anna, code)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.own_code" } },
    });
    expect(await redeem(ben, code)).toMatchObject({ status: 201, body: { otherName: "Anna" } });
  });

  it("US-SOZ-01 IL-14 a request in either direction refuses a second one with 409 friend.already_linked and the code stays unused", async () => {
    const anna = await fresh("Anna");
    const ben = await fresh("Ben");
    const cleo = await fresh("Cleo");
    await redeem(ben, await invite(anna));
    const again = await invite(anna);
    expect(await redeem(ben, again)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.already_linked" } },
    });
    const reverse = await invite(ben);
    expect(await redeem(anna, reverse)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.already_linked" } },
    });
    // The refused codes are not used up: somebody else redeems them.
    expect(await redeem(cleo, again)).toMatchObject({ status: 201 });
    expect(await redeem(cleo, reverse)).toMatchObject({ status: 201 });
  });
});

describe("US-SOZ-01 IL-15 limit on redeeming", () => {
  it("US-SOZ-01 IL-15 the sixth attempt of a subject in a minute is refused with 429 request.rate_limited and Retry-After; the database is not asked and the code stays unused", async () => {
    const anna = await fresh("Anna");
    const ben = await fresh("Ben");
    const code = await invite(anna);
    clock.t = 0;
    for (let i = 0; i < 5; i += 1) expect((await redeem(ben, UNKNOWN)).status).toBe(404);
    clock.t = 15_000;
    const query = vi.spyOn(pool, "query");
    const connect = vi.spyOn(pool, "connect");
    const refused = await redeem(ben, code);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("45");
    expect(refused.body).toEqual({ error: { code: "request.rate_limited", text: RATE_LIMITED } });
    expect(query).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    // The code is unused: after the window the same subject redeems it.
    clock.t = 60_000;
    expect(await redeem(ben, code)).toMatchObject({ status: 201, body: { otherName: "Anna" } });
  });

  it("US-SOZ-01 IL-15 the 21st attempt from one address in a minute is refused, whatever the subjects", async () => {
    const address = "10.7.7.7";
    clock.t = 0;
    for (let i = 0; i < 20; i += 1)
      expect((await redeem(await fresh("Gast"), UNKNOWN, address)).status).toBe(404);
    const late = await redeem(await fresh("Spät"), UNKNOWN, address);
    expect(late.status).toBe(429);
    expect(late.headers.get("retry-after")).toBe("60");
    expect((await redeem(await fresh("Andere"), UNKNOWN, "10.7.7.8")).status).toBe(404);
  });

  it("US-SOZ-01 IL-15 a refused attempt counts nowhere: it uses up no attempt of its address", async () => {
    const address = "10.8.8.8";
    const heavy = await fresh("Viel");
    clock.t = 0;
    for (let i = 0; i < 10; i += 1) await redeem(heavy, UNKNOWN, address); // 5 admitted, 5 refused
    for (let i = 0; i < 15; i += 1)
      expect((await redeem(await fresh("Gast"), UNKNOWN, address)).status).toBe(404); // 5 + 15 = 20 counted
    expect((await redeem(await fresh("Spät"), UNKNOWN, address)).status).toBe(429);
  });

  it("US-SOZ-01 IL-15 a forged token answers 401 and uses up no attempt of its address", async () => {
    const address = "10.9.9.9";
    clock.t = 0;
    for (let i = 0; i < 30; i += 1)
      expect(
        (await call(app, "forged:someone", "/friends/requests", { code: UNKNOWN }, address)).status,
      ).toBe(401);
    for (let i = 0; i < 20; i += 1)
      expect((await redeem(await fresh("Gast"), UNKNOWN, address)).status).toBe(404);
    expect((await redeem(await fresh("Spät"), UNKNOWN, address)).status).toBe(429);
  });

  it("US-SOZ-01 IL-15 only the redemption is limited: creating invitations is not", async () => {
    const anna = await fresh("Anna");
    clock.t = 0;
    for (let i = 0; i < 8; i += 1) await redeem(anna, UNKNOWN);
    expect((await call(app, `valid:${anna}`, "/friends/invitations", {})).status).toBe(201);
  });

  it("US-SOZ-01 IL-15 without the limit option nothing is limited", async () => {
    const ben = await fresh("Ben");
    for (let i = 0; i < 8; i += 1)
      expect((await redeem(ben, UNKNOWN, undefined, free)).status).toBe(404);
  });
});

describe("US-SOZ-01 IL-9 IL-16 no leak of the code, no lookup", () => {
  it("US-SOZ-01 IL-9 a redemption and its refusals write the code and its hash to no log line", async () => {
    const lines: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const)
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(" "));
      });
    const anna = await fresh("Anna");
    const ben = await fresh("Ben");
    const code = await invite(anna);
    await redeem(ben, code);
    await redeem(ben, code);
    await redeem(anna, code);
    await redeem(ben, "hello");
    const compact = code.replaceAll("-", "");
    expect(lines.join("\n")).not.toContain(compact);
    expect(lines.join("\n")).not.toContain(code);
    expect(lines.join("\n")).not.toMatch(/sha256|code_hash/i);
  });

  it("US-SOZ-01 IL-16 no route tells anything about a code before its redemption: the only way in is the redemption", async () => {
    const anna = await fresh("Anna");
    const code = await invite(anna);
    const compact = code.replaceAll("-", "");
    const token = `Bearer valid:${anna}`;
    for (const path of [
      `/friends/invitations/${compact}`,
      `/friends/codes/${compact}`,
      `/friends/requests/${compact}`,
      `/friends/invitations?code=${compact}`,
      `/friends/requests?code=${compact}`,
    ]) {
      for (const method of ["GET", "HEAD"] as const) {
        const res = await app.request(path, { method, headers: { authorization: token } });
        // A route that answers 200 would reveal something about a code; the list of requests is the only 200 here and carries no code.
        const text = method === "GET" ? await res.text() : "";
        expect(text).not.toContain(compact);
        if (path.startsWith("/friends/requests?") && method === "GET")
          expect(JSON.parse(text)).toEqual({ incoming: [], outgoing: [] });
        else if (!path.startsWith("/friends/requests?")) expect([404, 405]).toContain(res.status);
      }
    }
  });
});
