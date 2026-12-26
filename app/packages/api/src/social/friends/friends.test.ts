import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { expectExactKeys, type KeyShape } from "../../exact-keys-test-helpers";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-SOZ-01: friend codes and requests through the API (real PostgreSQL).
let pool: Pool;
let admin: Pool; // superuser fixture pool: cross-tenant setup and cleanup (QG-D1)
const subA = `soz1-${randomUUID()}`;
const subB = `soz1-${randomUUID()}`;
const subC = `soz1-${randomUUID()}`;
const NAMES: Record<string, string> = { [subA]: "Anna", [subB]: "Ben", [subC]: "Cleo" };
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: NAMES[sub] ?? "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: Record<string, any>; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
  key: string | null = randomUUID(),
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  if (key && method !== "GET") headers["idempotency-key"] = key;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: res.status,
    body: (await res.json()) as Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
    headers: res.headers,
  };
}
const invite = async (sub: string) => (await call(sub, "POST", "/friends/invitations", {})).body;
const requests = async (sub: string) => (await call(sub, "GET", "/friends/requests")).body;
const redeem = (sub: string, code: string) => call(sub, "POST", "/friends/requests", { code });

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool });
  for (const sub of [subA, subB, subC]) await call(sub, "GET", "/account");
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [
    [subA, subB, subC, ...Object.keys(NAMES).filter((k) => /^soz[23]-/.test(k))],
  ]);
  await pool.end();
  await admin.end();
});

describe("US-SOZ-01 sign-in and input", () => {
  it("US-SOZ-01 all friend routes without a token: 401", async () => {
    expect((await call(null, "POST", "/friends/invitations", {})).status).toBe(401);
    expect((await call(null, "POST", "/friends/requests", { code: "x" })).status).toBe(401);
    expect((await call(null, "GET", "/friends/requests")).status).toBe(401);
  });

  it("US-SOZ-01 POST /friends/requests without Idempotency-Key: 400, nothing written", async () => {
    const r = await call(subB, "POST", "/friends/requests", { code: "x" }, null);
    expect(r).toMatchObject({ status: 400, body: { error: { code: "idempotency.key_missing" } } });
  });

  it("US-SOZ-01 a request without a code or with a number: 400 with a stable code", async () => {
    expect(await call(subB, "POST", "/friends/requests", {})).toMatchObject({
      status: 400,
      body: { error: { code: "input.invalid" } },
    });
    expect((await call(subB, "POST", "/friends/requests", { code: 5 })).status).toBe(400);
  });
});

describe("US-SOZ-01 invite, redeem, request", () => {
  it("US-SOZ-01 IL-1 invite answers 201 with a code that is not cached", async () => {
    const r = await call(subA, "POST", "/friends/invitations", {});
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.body["code"]).toMatch(/^[0-9A-HJKMNP-TV-Z-]{29}$/);
    expect(r.body["code"].split("-")).toHaveLength(6);
    expect(new Date(r.body["expiresAt"]).getTime()).toBeGreaterThan(Date.now() + 6.9 * 86_400_000);
  });

  it("US-SOZ-01 IL-17 redeeming shows the request with the display name to the inviter, not yet a friendship", async () => {
    const { code } = await invite(subA);
    const r = await redeem(subB, code);
    expect(r).toMatchObject({ status: 201, body: { otherName: "Anna", direction: "sent" } });
    expect((await requests(subA)).incoming).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ otherName: "Ben", direction: "received" }),
      ]),
    );
    expect((await requests(subB)).outgoing).toEqual(
      expect.arrayContaining([expect.objectContaining({ otherName: "Anna" })]),
    );
  });

  it("US-SOZ-01 a third account sees none of it (P-04, P-05)", async () => {
    expect(await requests(subC)).toEqual({ incoming: [], outgoing: [] });
  });

  it("US-SOZ-01 IL-10 IL-12 a used code answers 409 friend.code_used, an unknown one 404 friend.unknown_code", async () => {
    const { code } = await invite(subC);
    await redeem(subB, code);
    expect(await redeem(subA, code)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.code_used" } },
    });
    expect(await redeem(subA, "0000-0000-0000-0000-0000-0000")).toMatchObject({
      status: 404,
      body: { error: { code: "friend.unknown_code" } },
    });
  });

  it("US-SOZ-01 IL-13 IL-14 an own code answers 409 friend.own_code; a duplicate request 409 friend.already_linked", async () => {
    const own = await invite(subA);
    expect(await redeem(subA, own["code"])).toMatchObject({
      status: 409,
      body: { error: { code: "friend.own_code" } },
    });
    expect(await redeem(subB, own["code"])).toMatchObject({
      status: 409,
      body: { error: { code: "friend.already_linked" } },
    });
  });

  it("US-SOZ-01 IL-11 IL-12 an expired code answers 409 friend.code_expired", async () => {
    const { code } = await invite(subA);
    await admin.query(
      "update friend_code set created_at = now() - interval '8 days', expires_at = now() - interval '1 day' where created_by in (select id from account where subject = $1)",
      [subA],
    );
    expect(await redeem(subC, code)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.code_expired" } },
    });
  });
});

describe("US-SOZ-02 answer through the API", () => {
  const request = async (inviter: string, redeemer: string) => {
    const { code } = await invite(inviter);
    await redeem(redeemer, code);
    const incoming = (await requests(inviter)).incoming as { id: string; otherName: string }[];
    return incoming.find((r) => r.otherName === NAMES[redeemer]) as { id: string };
  };
  const answer = (sub: string | null, id: string, decision: unknown, key?: string | null) =>
    call(sub, "POST", `/friends/requests/${id}/answer`, { decision }, key);
  const subD = `soz2-${randomUUID()}`;
  const subE = `soz2-${randomUUID()}`;
  NAMES[subD] = "Dora";
  NAMES[subE] = "Emil";

  it("US-SOZ-02 answer without a token: 401, without a valid decision: 400", async () => {
    expect((await answer(null, randomUUID(), "accept")).status).toBe(401);
    expect((await answer(subA, randomUUID(), "maybe")).status).toBe(400);
  });

  it("US-SOZ-02 accepting makes both sides friends and the request disappears", async () => {
    await call(subD, "GET", "/account");
    await call(subE, "GET", "/account");
    const r = await request(subD, subE);
    expect(await answer(subD, r.id, "accept")).toMatchObject({
      status: 200,
      body: { status: "confirmed" },
    });
    expect((await call(subD, "GET", "/friends")).body["friends"]).toMatchObject([{ name: "Emil" }]);
    expect((await call(subE, "GET", "/friends")).body["friends"]).toMatchObject([{ name: "Dora" }]);
    expect(await requests(subD)).toEqual({ incoming: [], outgoing: [] });
    expect(await answer(subD, r.id, "decline")).toMatchObject({
      status: 409,
      body: { error: { code: "friend.request_answered" } },
    });
  });

  it("US-SOZ-02 declining shows the sender 'declined' and nothing to the receiver; a third account gets 404", async () => {
    const r = await request(subA, subC);
    expect((await answer(subB, r.id, "accept")).status).toBe(404);
    expect(await answer(subA, r.id, "decline")).toMatchObject({
      status: 200,
      body: { status: "declined" },
    });
    expect((await requests(subC)).outgoing).toEqual(
      expect.arrayContaining([expect.objectContaining({ otherName: "Anna", status: "declined" })]),
    );
    expect((await requests(subA)).incoming).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ otherName: "Cleo" })]),
    );
    expect((await call(subC, "GET", "/friends")).body["friends"]).toEqual([]);
  });

  it("US-SOZ-02 the sender cannot answer its own request: 404", async () => {
    const { code } = await invite(subE);
    const sent = await redeem(subB, code);
    expect((await answer(subB, sent.body["id"], "accept")).status).toBe(404);
  });
});

describe("US-SOZ-02 withdraw a sent request through the API", () => {
  const subW = `soz2-${randomUUID()}`;
  const subX = `soz2-${randomUUID()}`;
  const subY = `soz2-${randomUUID()}`;
  NAMES[subW] = "Wiebke";
  NAMES[subX] = "Xaver";
  NAMES[subY] = "Yvonne";
  const withdraw = (sub: string | null, id: string, key?: string | null) =>
    call(sub, "POST", `/friends/requests/${id}/withdraw`, {}, key);
  const sentBy = async (sender: string) =>
    (await requests(sender)).outgoing as { id: string; status: string }[];

  it("US-SOZ-02 SR-1 withdraw without a token: 401, without an Idempotency-Key: 400, nothing written", async () => {
    await call(subW, "GET", "/account");
    await call(subX, "GET", "/account");
    const { code } = await invite(subX);
    await redeem(subW, code);
    const id = (await sentBy(subW))[0]?.id as string;
    expect((await withdraw(null, id)).status).toBe(401);
    expect(await withdraw(subW, id, null)).toMatchObject({
      status: 400,
      body: { error: { code: "idempotency.key_missing" } },
    });
    expect((await sentBy(subW)).map((r) => r.id)).toEqual([id]);
  });

  it("US-SOZ-02 SR-1 the sender withdraws: 200 and the request is gone on both sides", async () => {
    const id = (await sentBy(subW))[0]?.id as string;
    expect(await withdraw(subW, id)).toMatchObject({
      status: 200,
      body: { status: "withdrawn" },
    });
    expect(await requests(subW)).toEqual({ incoming: [], outgoing: [] });
    expect(await requests(subX)).toEqual({ incoming: [], outgoing: [] });
  });

  it("US-SOZ-02 SR-3 the receiver, a third account and an unknown id get 404 friend.request_not_found", async () => {
    await call(subY, "GET", "/account");
    const { code } = await invite(subX);
    await redeem(subW, code);
    const incoming = (await requests(subX)).incoming as { id: string }[];
    const sent = (await sentBy(subW))[0]?.id as string;
    expect(await withdraw(subX, incoming[0]?.id as string)).toMatchObject({
      status: 404,
      body: { error: { code: "friend.request_not_found" } },
    });
    expect(await withdraw(subY, sent)).toMatchObject({
      status: 404,
      body: { error: { code: "friend.request_not_found" } },
    });
    expect(await withdraw(subW, randomUUID())).toMatchObject({
      status: 404,
      body: { error: { code: "friend.request_not_found" } },
    });
    expect((await requests(subX)).incoming).toHaveLength(1);
  });

  it("US-SOZ-02 SR-4 a request the receiver answered: 409 friend.request_answered", async () => {
    const incoming = (await requests(subX)).incoming as { id: string }[];
    const sent = (await sentBy(subW))[0]?.id as string;
    await call(subX, "POST", `/friends/requests/${incoming[0]?.id}/answer`, {
      decision: "decline",
    });
    expect(await withdraw(subW, sent)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.request_answered" } },
    });
    expect((await sentBy(subW))[0]?.status).toBe("declined");
  });

  it("US-SOZ-02 SR-5 a repeat of the withdraw with the same key gets the stored first answer; a new key gets 404", async () => {
    const { code } = await invite(subY);
    await redeem(subW, code);
    const id = (await sentBy(subW)).find((r) => r.status === "requested")?.id as string;
    const key = randomUUID();
    const first = await withdraw(subW, id, key);
    expect(first).toMatchObject({ status: 200, body: { status: "withdrawn" } });
    expect(await withdraw(subW, id, key)).toMatchObject({ status: 200, body: first.body });
    expect(await withdraw(subW, id)).toMatchObject({
      status: 404,
      body: { error: { code: "friend.request_not_found" } },
    });
  });

  it("US-SOZ-02 SR-6 the withdrawn request's code stays used: 409 friend.code_used", async () => {
    const { code } = await invite(subY);
    await redeem(subW, code);
    const id = (await sentBy(subW)).find((r) => r.status === "requested")?.id as string;
    await withdraw(subW, id);
    expect(await redeem(subW, code)).toMatchObject({
      status: 409,
      body: { error: { code: "friend.code_used" } },
    });
    const after = await requests(subW);
    expect(after.incoming).toEqual([]);
    expect(after.outgoing).not.toContainEqual(expect.objectContaining({ id }));
  });
});

describe("US-SOZ-03 end a friendship through the API", () => {
  const subF = `soz3-${randomUUID()}`;
  const subG = `soz3-${randomUUID()}`;
  NAMES[subF] = "Fiona";
  NAMES[subG] = "Gero";
  it("US-SOZ-03 ending removes the friend on both sides; a stranger and an unknown id get 404", async () => {
    await call(subF, "GET", "/account");
    await call(subG, "GET", "/account");
    const { code } = await invite(subF);
    await redeem(subG, code);
    const incoming = (await requests(subF)).incoming as { id: string }[];
    await call(subF, "POST", `/friends/requests/${incoming[0]?.id}/answer`, { decision: "accept" });
    const friendId = (await call(subF, "GET", "/friends")).body["friends"][0].id as string;
    expect((await call(null, "POST", `/friends/${friendId}/end`, {})).status).toBe(401);
    expect((await call(subA, "POST", `/friends/${friendId}/end`, {})).status).toBe(404);
    expect(await call(subF, "POST", `/friends/${randomUUID()}/end`, {})).toMatchObject({
      status: 404,
      body: { error: { code: "friend.not_found" } },
    });
    expect(await call(subF, "POST", `/friends/${friendId}/end`, {})).toMatchObject({
      status: 200,
      body: { status: "ended" },
    });
    expect((await call(subF, "GET", "/friends")).body["friends"]).toEqual([]);
    expect((await call(subG, "GET", "/friends")).body["friends"]).toEqual([]);
  });
});

// US-QG-05 QG-D2: the friend list and the requests carry the whitelisted fields only (US-SOZ-01 to US-SOZ-03).
const REQUEST: KeyShape = { id: true, otherName: true, direction: true, status: true };
const FRIEND: KeyShape = { id: true, name: true, since: true, sharedSpecies: true };
describe("US-QG-05 QG-D2 the friend routes carry only the whitelisted fields", () => {
  const [subH, subI, subJ] = [0, 1, 2].map(() => `soz2-${randomUUID()}`) as [
    string,
    string,
    string,
  ];
  NAMES[subH] = "Hanna";
  NAMES[subI] = "Ivo";
  NAMES[subJ] = "Jana";

  it("US-QG-05 QG-D2 open requests on both sides, the friend list and a declined request carry only the whitelisted fields", async () => {
    for (const sub of [subH, subI, subJ]) await call(sub, "GET", "/account");
    // Ivo asks Hanna (incoming for Hanna), and Hanna asks Jana (outgoing for Hanna): both lists are filled.
    const toHanna = await invite(subH);
    const sent = await redeem(subI, toHanna.code);
    expect(sent.status).toBe(201);
    expectExactKeys(sent.body, REQUEST, "POST /friends/requests");
    const toJana = await invite(subJ);
    expect((await redeem(subH, toJana.code)).status).toBe(201);
    const open = await requests(subH);
    expect(open.incoming).toEqual([
      expect.objectContaining({ otherName: "Ivo", direction: "received" }),
    ]);
    expect(open.outgoing).toEqual([
      expect.objectContaining({ otherName: "Jana", direction: "sent", status: "requested" }),
    ]);
    expectExactKeys(open, { incoming: [REQUEST], outgoing: [REQUEST] }, "GET /friends/requests");

    // Hanna accepts Ivo: the friend list carries the name, the since date and the shared count, nothing else.
    await call(subH, "POST", `/friends/requests/${open.incoming[0].id}/answer`, {
      decision: "accept",
    });
    const list = (await call(subH, "GET", "/friends")).body;
    expectExactKeys(list, { friends: [FRIEND] }, "GET /friends");

    // Jana declines Hanna: Hanna sees "not accepted" without a time (US-SOZ-02); Jana's incoming list is filled first.
    const janaSees = await requests(subJ);
    expectExactKeys(
      { incoming: janaSees.incoming },
      { incoming: [REQUEST] },
      "GET /friends/requests",
    );
    await call(subJ, "POST", `/friends/requests/${janaSees.incoming[0].id}/answer`, {
      decision: "decline",
    });
    const declined = await requests(subH);
    expect(declined.outgoing).toEqual([expect.objectContaining({ status: "declined" })]);
    expectExactKeys(
      { outgoing: declined.outgoing },
      { outgoing: [REQUEST] },
      "GET /friends/requests",
    );
  });
});
