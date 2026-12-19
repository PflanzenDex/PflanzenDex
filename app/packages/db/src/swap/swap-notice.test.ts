import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createAccountWithName,
  createFixtureSpecimen,
  deleteAccountsWithCatalog,
} from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool } from "../kernel/index.ts";
import { FriendsPostgres, SharingPostgres } from "../social/index.ts";
import { OffersPostgres, SwapsPostgres } from "./index.ts";
import { SwapNoticePostgres, SwapNoticeRosterPostgres } from "./swap-notice.ts";

// US-SOZ-12 (issue 3000): the giver's swap notice on real PostgreSQL (`make db-up`). The roster is the owner's view of
// the due notices; the row and its outcome are the giver's own, never the requester's (P-04).
let pool: Pool;
let admin: Pool; // superuser fixture pool: observes the rows across accounts
let swaps: SwapsPostgres;
let offers: OffersPostgres;
let sharing: SharingPostgres;
let friends: FriendsPostgres;
let roster: SwapNoticeRosterPostgres;
let notices: SwapNoticePostgres;
const [giver, requester] = [randomUUID(), randomUUID()];
// Friend codes use the Crockford alphabet of the friends module (no I, L, O, U); hex digits map into it.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () =>
  Array.from(
    randomUUID().replace(/-/g, "").slice(0, 24),
    (c) => CODE_ALPHABET[parseInt(c, 16)],
  ).join("");

async function befriend(a: string, b: string) {
  const code = newCode();
  await friends.createCode(a, { code, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
  await friends.requestWithCode(b, code);
  const id = (await friends.openRequests(a))[0]?.id as string;
  await friends.answer(a, id, true);
}

/** An open offer of the giver, shared with friends (the precondition of a request, US-SOZ-08). */
async function offer(name: string) {
  const specimenId = await createFixtureSpecimen(pool, giver, name);
  await sharing.set(giver, specimenId, true, false);
  const o = (await offers.create(giver, {
    specimenId,
    type: "cutting",
    mode: "swap",
    wish: null,
    note: null,
  })) as { id: string };
  return o.id;
}

/** The requester asks for the offer; the giver sees it from `visibleFrom` on (US-TAU-03). */
async function request(offerId: string, visibleFrom: Date): Promise<string> {
  const r = await swaps.request(
    requester,
    offerId,
    { specimenId: null, text: "Gern" },
    visibleFrom.toISOString(),
  );
  if (!r.swapId) throw new Error(`request refused: ${r.outcome}`);
  return r.swapId;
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
  await createAccountWithName(pool, giver, `G-${giver.slice(0, 4)}`);
  await createAccountWithName(pool, requester, `R-${requester.slice(0, 4)}`);
  await befriend(giver, requester);
});
afterAll(async () => {
  await deleteAccountsWithCatalog([giver, requester]);
  await pool.end();
  await admin.end();
});

const ago = (ms: number) => new Date(Date.now() - ms);
const ahead = (ms: number) => new Date(Date.now() + ms);

describe("US-SOZ-12 the roster lists the giver's visible requests only", () => {
  it("US-SOZ-12 a visible request is due for the giver, and not for the requester's own row", async () => {
    const swapId = await request(await offer("Benachrichtigt"), ago(60_000));
    const due = await roster.due(new Date());
    expect(due).toContainEqual({ userId: giver, swapId });
    expect(due.find((d) => d.swapId === swapId && d.userId === requester)).toBeUndefined();
  });

  it("US-SOZ-12 a request the giver cannot see yet is not due", async () => {
    const swapId = await request(await offer("Noch verborgen"), ahead(30_000));
    const due = await roster.due(new Date());
    expect(due.map((d) => d.swapId)).not.toContain(swapId);
  });

  it("US-SOZ-12 a request taken back inside its undo window never becomes due", async () => {
    const o = await offer("Zurueckgenommen");
    const swapId = await request(o, ahead(30_000));
    expect(await swaps.undoRequest(requester, o, new Date().toISOString())).toBe("undone");
    const due = await roster.due(new Date());
    expect(due.map((d) => d.swapId)).not.toContain(swapId);
  });
});

describe("US-SOZ-12 the giver reads and settles the notice of the own row only", () => {
  it("US-SOZ-12 the giver's row carries the requester's name and the species, nothing else (P-05)", async () => {
    const swapId = await request(await offer("Zeile lesen"), ago(60_000));
    const row = await notices.find(giver, swapId);
    expect(row).toMatchObject({ status: "requested", type: "cutting", notice: null });
    expect(row?.otherName).toBe(`R-${requester.slice(0, 4)}`);
    expect(await notices.find(requester, swapId)).toBeNull();
  });

  it("US-SOZ-12 the outcome is written once and the request leaves the roster", async () => {
    const swapId = await request(await offer("Einmal"), ago(60_000));
    await notices.settle(giver, swapId, "delivered");
    await notices.settle(giver, swapId, "failed");
    expect((await notices.find(giver, swapId))?.notice).toBe("delivered");
    expect((await roster.due(new Date())).map((d) => d.swapId)).not.toContain(swapId);
  });

  it("US-SOZ-12 the requester cannot settle the giver's notice (P-04)", async () => {
    const swapId = await request(await offer("Fremd"), ago(60_000));
    await notices.settle(requester, swapId, "delivered");
    const stored = await admin.query<{ notice: string | null }>(
      `select visible_notice as notice from swap where swap_id = $1 and role = 'giver'`,
      [swapId],
    );
    expect(stored.rows[0]?.notice).toBeNull();
  });
});
