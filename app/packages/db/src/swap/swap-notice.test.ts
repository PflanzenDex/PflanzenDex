import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createAccountWithName,
  createFixtureSpecimen,
  deleteAccountsWithCatalog,
} from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { FriendsPostgres, SharingPostgres } from "../social/index.ts";
import { OffersPostgres, SwapsPostgres } from "./index.ts";
import { SwapNoticePostgres, SwapNoticeRosterPostgres } from "./swap-notice.ts";

// US-SOZ-12 (issue 3000) on real PostgreSQL (`make db-up`): the adapters of the swap notice. The roster, the due
// requests, the outcome written once, and the giver's own rows only (P-04). The held cases (a pause, calm mode, the
// switch `swap`, the push of several requests) run the core handler over the real adapters in
// `api/src/monitoring/swap-notice-held.test.ts`: `db` may not read the tables of `account`, `monitoring` or
// `achievements` from `swap` (AB-9, boundaries), and the api composes the modules.

let pool: Pool;
let admin: Pool; // superuser fixture pool: observes the rows across accounts
let swaps: SwapsPostgres;
let offers: OffersPostgres;
let sharing: SharingPostgres;
let friends: FriendsPostgres;
let roster: SwapNoticeRosterPostgres;
let notices: SwapNoticePostgres;
const accounts: string[] = [];
const ago = (ms: number) => new Date(Date.now() - ms);
const now = () => new Date();
// Friend codes use the Crockford alphabet of the friends module (no I, L, O, U); hex digits map into it.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () =>
  Array.from(
    randomUUID().replace(/-/g, "").slice(0, 24),
    (c) => CODE_ALPHABET[parseInt(c, 16)],
  ).join("");

interface Pair {
  readonly giver: string;
  readonly requester: string;
}

type OfferType = "cutting" | "plant" | "offshoot";

/** Two accounts, befriended: the requester is "Anna", the giver has an open offer for each request (US-SOZ-08). */
async function pair(): Promise<Pair> {
  const giver = randomUUID();
  const requester = randomUUID();
  accounts.push(giver, requester);
  await createAccountWithName(pool, giver, `G-${giver.slice(0, 4)}`);
  await createAccountWithName(pool, requester, "Anna");
  await befriend(giver, requester);
  return { giver, requester };
}

async function befriend(a: string, b: string): Promise<void> {
  const code = newCode();
  await friends.createCode(a, { code, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
  await friends.requestWithCode(b, code);
  const id = (await friends.openRequests(a))[0]?.id as string;
  await friends.answer(a, id, true);
}

/** An open offer of the giver, shared with friends (the precondition of a request, US-SOZ-08). */
async function offer(p: Pair, name: string, type: OfferType = "cutting"): Promise<string> {
  const specimenId = await createFixtureSpecimen(pool, p.giver, name);
  await sharing.set(p.giver, specimenId, true, false);
  const o = (await offers.create(p.giver, {
    specimenId,
    type,
    mode: "swap",
    wish: null,
    note: null,
  })) as { id: string };
  return o.id;
}

/** The requester asks for the offer; the giver sees it from `visibleFrom` on (US-TAU-03). */
async function request(p: Pair, offerId: string, visibleFrom: Date): Promise<string> {
  const r = await swaps.request(
    p.requester,
    offerId,
    { specimenId: null, text: "Gern" },
    visibleFrom.toISOString(),
  );
  if (!r.swapId) throw new Error(`request refused: ${r.outcome}`);
  return r.swapId;
}

/** A request the giver can see now, of the given kind. */
const openRequest = async (p: Pair, name: string, type: OfferType = "cutting"): Promise<string> =>
  request(p, await offer(p, name, type), ago(60_000));

/** The outcome on the giver's row, read as the owner (the row is the giver's, P-04). */
async function noticeOf(giver: string, swapId: string): Promise<string | null> {
  const r = await admin.query<{ notice: string | null }>(
    `select visible_notice as notice from swap where swap_id = $1 and role = 'giver' and account_id = $2`,
    [swapId, giver],
  );
  return r.rows[0]?.notice ?? null;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  swaps = new SwapsPostgres(pool);
  offers = new OffersPostgres(pool);
  sharing = new SharingPostgres(pool);
  friends = new FriendsPostgres(pool);
  roster = new SwapNoticeRosterPostgres(pool);
  notices = new SwapNoticePostgres(pool);
});
afterAll(async () => {
  await deleteAccountsWithCatalog(accounts);
  await pool.end();
  await admin.end();
});

describe("US-SOZ-12 the adapters: the roster, the due requests and the outcome", () => {
  it("US-SOZ-12 a visible request is due for the giver and for nobody else (P-04)", async () => {
    const p = await pair();
    const swapId = await openRequest(p, "Benachrichtigt");
    expect(await roster.due(now())).toContain(p.giver);
    expect(await notices.due(p.giver, now())).toEqual([
      expect.objectContaining({ swapId, otherName: "Anna", type: "cutting" }),
    ]);
    expect(await notices.due(p.requester, now())).toEqual([]);
  });

  it("US-SOZ-12 a request the giver cannot see yet is not due (US-TAU-03)", async () => {
    const p = await pair();
    const hidden = await request(p, await offer(p, "Verborgen"), new Date(Date.now() + 30_000));
    expect((await notices.due(p.giver, now())).map((d) => d.swapId)).not.toContain(hidden);
  });

  it("US-SOZ-12 a request undone inside its undo window never becomes due", async () => {
    const p = await pair();
    const o = await offer(p, "Zurueckgenommen");
    const swapId = await request(p, o, new Date(Date.now() + 30_000));
    expect(await swaps.undoRequest(p.requester, o, new Date().toISOString())).toBe("undone");
    expect((await notices.due(p.giver, now())).map((d) => d.swapId)).not.toContain(swapId);
  });

  it("US-SOZ-12 the outcome is written once, and the requester cannot write the giver's row (P-04)", async () => {
    const p = await pair();
    const swapId = await openRequest(p, "Einmal");
    await withAccount(pool, p.requester, (c) =>
      c.query(
        `update swap set visible_notice = 'delivered' where swap_id = $1 and role = 'giver'`,
        [swapId],
      ),
    );
    expect(await noticeOf(p.giver, swapId)).toBeNull();
    const stale = (await notices.due(p.giver, now())).filter((d) => d.swapId === swapId);
    await notices.settle(p.giver, stale, "delivered");
    await notices.settle(p.giver, stale, "failed");
    expect(await noticeOf(p.giver, swapId)).toBe("delivered");
    expect((await notices.due(p.giver, now())).map((d) => d.swapId)).not.toContain(swapId);
  });

  it("US-SOZ-12 the app role cannot run the worker's roster of due notices, the owner role can (the cap is set by the worker)", async () => {
    const p = await pair();
    await openRequest(p, "Nur Worker");
    await expect(
      withAccount(pool, p.giver, (c) => c.query("select * from swap_notices_due(now())")),
    ).rejects.toThrow();
    await expect(
      withAccount(pool, p.giver, (c) => c.query("select * from swap_counter_notices_due(now())")),
    ).rejects.toThrow();
    expect(await roster.due(now())).toContain(p.giver);
  });
});
