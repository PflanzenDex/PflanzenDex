import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createAccountWithName,
  createFixtureSpecimen,
  deleteAccountsWithCatalog,
} from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { SharingPostgres, FriendsPostgres } from "../social/index.ts";
import { OffersPostgres, SwapsPostgres } from "./index.ts";

// US-TAU-02, US-TAU-03, FR-TAU-03, US-SOZ-12: a Yes is held until `visible_from`, the giver never sees an undone one
// (real PostgreSQL, `make db-up`; migration 0019).
let pool: Pool;
let admin: Pool; // superuser fixture pool: cross-tenant observation and cleanup (#294)
let swaps: SwapsPostgres;
let offers: OffersPostgres;
let sharing: SharingPostgres;
let friends: FriendsPostgres;
const [anna, ben, cleo] = [randomUUID(), randomUUID(), randomUUID()];
let seed = 0;
const newCode = () => {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let n = Date.now() * 1000 + ++seed;
  let out = "";
  for (let i = 0; i < 24; i++) {
    out += alphabet[n % 32];
    n = Math.floor(n / 32) + i * 7 + seed;
  }
  return out;
};

async function befriend(a: string, b: string) {
  const code = newCode();
  await friends.createCode(a, { code, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
  await friends.requestWithCode(b, code);
  const id = (await friends.openRequests(a))[0]?.id as string;
  await friends.answer(a, id, true);
}

/** An open offer of `owner`, shared with friends: the giver is `owner`, the Yes comes from a friend. */
async function offer(owner: string, name: string) {
  const s = await createFixtureSpecimen(pool, owner, name);
  await sharing.set(owner, s, true, false);
  const o = (await offers.create(owner, {
    specimenId: s,
    type: "cutting",
    mode: "give_away",
    wish: null,
    note: null,
  })) as { id: string };
  return o.id;
}

const inFuture = () => new Date(Date.now() + 3_600_000).toISOString();
const inPast = "2020-01-01T00:00:00.000Z";
const now = () => new Date().toISOString();

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  swaps = new SwapsPostgres(pool);
  offers = new OffersPostgres(pool);
  sharing = new SharingPostgres(pool);
  friends = new FriendsPostgres(pool);
  for (const id of [anna, ben, cleo]) await createAccountWithName(pool, id, `H-${id.slice(0, 4)}`);
  await befriend(anna, ben);
  await befriend(anna, cleo);
});

afterAll(async () => {
  await deleteAccountsWithCatalog([anna, ben, cleo]);
  await pool.end();
  await admin.end();
});

describe("US-TAU-03 the request keeps the instant the giver sees it", () => {
  it("US-TAU-03 both sides carry visible_from: the giver's list shows it, the requester's row too", async () => {
    const offerId = await offer(anna, "Fuer visible");
    const visible = "2026-10-17T10:00:08.000Z";
    const r = await swaps.request(ben, offerId, { specimenId: null, text: null }, visible);
    expect(r.outcome).toBe("requested");
    const giver = (await swaps.list(anna)).find((s) => s.offerId === offerId);
    expect(giver?.role).toBe("giver");
    expect(giver?.visibleFrom).toBe(visible);
    const recipient = (await swaps.list(ben)).find((s) => s.offerId === offerId);
    expect(recipient?.visibleFrom).toBe(visible);
  });

  it("FR-TAU-03 the previous app version's three-argument request still writes a request the giver sees", async () => {
    const offerId = await offer(anna, "Fuer alte Version");
    const outcome = await withAccount(pool, ben, (c) =>
      c.query<{ outcome: string }>(`select outcome from request_swap($1, $2, $3)`, [
        offerId,
        null,
        null,
      ]),
    );
    expect(outcome.rows[0]?.outcome).toBe("requested");
    const giver = (await swaps.list(anna)).find((s) => s.offerId === offerId);
    expect(Date.parse(giver?.visibleFrom ?? "")).toBeLessThanOrEqual(Date.now());
  });
});

describe("US-TAU-02 a Yes can be taken back while the giver cannot see it", () => {
  it("US-TAU-02 undo inside the window deletes both sides, and a second undo is not found", async () => {
    const offerId = await offer(anna, "Fuer undo");
    await swaps.request(ben, offerId, { specimenId: null, text: null }, inFuture());
    expect(await swaps.undoRequest(ben, offerId, now())).toBe("undone");
    expect((await swaps.list(anna)).some((s) => s.offerId === offerId)).toBe(false);
    expect((await swaps.list(ben)).some((s) => s.offerId === offerId)).toBe(false);
    expect(await swaps.undoRequest(ben, offerId, now())).toBe("not_found");
  });

  it("US-TAU-02 undo after visible_from is refused window_closed, and nothing is deleted", async () => {
    const offerId = await offer(anna, "Fuer zu spaet");
    await swaps.request(ben, offerId, { specimenId: null, text: null }, inPast);
    expect(await swaps.undoRequest(ben, offerId, now())).toBe("window_closed");
    expect((await swaps.list(anna)).some((s) => s.offerId === offerId)).toBe(true);
    expect((await swaps.list(ben)).some((s) => s.offerId === offerId)).toBe(true);
  });

  it("US-TAU-02 another keeper cannot take my Yes back; the giver's row stays", async () => {
    const offerId = await offer(anna, "Fuer fremd");
    await swaps.request(ben, offerId, { specimenId: null, text: null }, inFuture());
    expect(await swaps.undoRequest(cleo, offerId, now())).toBe("not_found");
    expect((await swaps.list(anna)).some((s) => s.offerId === offerId)).toBe(true);
    expect((await swaps.list(ben)).some((s) => s.offerId === offerId)).toBe(true);
  });

  it("US-TAU-02 a missing request is not found, and nothing is deleted", async () => {
    const offerId = await offer(anna, "Fuer nichts");
    expect(await swaps.undoRequest(ben, offerId, now())).toBe("not_found");
    expect((await swaps.list(anna)).some((s) => s.offerId === offerId)).toBe(false);
  });
});
