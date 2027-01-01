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

// US-SOZ-10 (issue 2999) on real PostgreSQL (`make db-up`): the requester changes the counter-offer of an open request.
// Both rows change in one transaction; a change the giver cannot see yet is silent; a visible change is due for one
// notice of its own (US-SOZ-12); the rows reach their own account only (P-04, P-05).

let pool: Pool;
let admin: Pool; // superuser fixture pool: observes the rows across accounts
let swaps: SwapsPostgres;
let offers: OffersPostgres;
let sharing: SharingPostgres;
let friends: FriendsPostgres;
let roster: SwapNoticeRosterPostgres;
let notices: SwapNoticePostgres;
const accounts: string[] = [];
/** The name of the approved example species of the fixtures (`createFixtureReviewedSpeciesAt`). */
const APPROVED_SPECIES = "Fixtureus approbatus";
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

/** Two befriended accounts: `requester` asks for an offer of `giver` (US-SOZ-09). */
async function pair(): Promise<Pair> {
  const giver = randomUUID();
  const requester = randomUUID();
  accounts.push(giver, requester);
  await createAccountWithName(pool, giver, `G-${giver.slice(0, 4)}`);
  await createAccountWithName(pool, requester, `R-${requester.slice(0, 4)}`);
  await befriend(giver, requester);
  return { giver, requester };
}

async function befriend(a: string, b: string): Promise<string> {
  const code = newCode();
  await friends.createCode(a, { code, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
  await friends.requestWithCode(b, code);
  const id = (await friends.openRequests(a))[0]?.id as string;
  await friends.answer(a, id, true);
  return (await friends.friends(a)).find((f) => f.accountId === b)?.id as string;
}

/** An offer of `owner`, shared with friends; `mode` decides whether a counter-offer is allowed. */
async function offer(owner: string, name: string, mode: "swap" | "give_away" = "swap") {
  const s = await createFixtureSpecimen(pool, owner, name);
  await sharing.set(owner, s, true, false);
  const o = (await offers.create(owner, {
    specimenId: s,
    type: "cutting",
    mode,
    wish: null,
    note: null,
  })) as { id: string };
  return { specimenId: s, offerId: o.id };
}

/** A request of the requester for a fresh offer of the giver; `visibleFrom` null means now. */
async function requested(
  p: Pair,
  name: string,
  visibleFrom: string | null = null,
  mode: "swap" | "give_away" = "swap",
) {
  const o = await offer(p.giver, name, mode);
  const r = await swaps.request(
    p.requester,
    o.offerId,
    { specimenId: null, text: null },
    visibleFrom,
  );
  return { ...o, swapId: r.swapId as string };
}

/** A specimen of `owner` that is shared with friends: the counter-offer the requester brings. */
async function sharedSpecimen(owner: string, name: string): Promise<string> {
  const s = await createFixtureSpecimen(pool, owner, name);
  await sharing.set(owner, s, true, false);
  return s;
}

const row = async (user: string, swapId: string) =>
  (await swaps.list(user)).find((s) => s.swapId === swapId);

/** The stored columns of both sides, across accounts (superuser fixture pool). */
async function stored(swapId: string) {
  const r = await admin.query<{
    role: string;
    changed: boolean;
    at: string | null;
    notice: string | null;
    specimen: string | null;
    text: string | null;
    proposal: boolean;
  }>(
    `select role, counter_changed_at is not null as changed,
            to_char(counter_changed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at,
            counter_notice as notice, counter_specimen_id as specimen, counter_text as text, proposal
       from swap where swap_id = $1 order by role`,
    [swapId],
  );
  return Object.fromEntries(r.rows.map((x) => [x.role, x]));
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

describe("US-SOZ-10 changing the counter-offer of an open request", () => {
  it("the requester changes the counter-offer: both rows change at once, the giver's row shows the species name only", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 1");
    const mine = await sharedSpecimen(p.requester, "Mein Ableger");
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Tausch?" }),
    ).toEqual({ outcome: "ok", changed: true });
    expect(await row(p.requester, r.swapId)).toMatchObject({
      counterName: APPROVED_SPECIES,
      counterText: "Tausch?",
    });
    expect(await row(p.giver, r.swapId)).toMatchObject({
      counterName: APPROVED_SPECIES,
      counterText: "Tausch?",
    });
    const s = await stored(r.swapId);
    expect(s.recipient?.specimen).toBe(mine);
    expect(s.giver?.specimen ?? null).toBeNull();
  });

  it("a text-only change writes the text on both rows and clears the counter specimen", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 2");
    const mine = await sharedSpecimen(p.requester, "Mein Ableger 2");
    await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: null });
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: null, text: "Nur Text" }),
    ).toEqual({ outcome: "ok", changed: true });
    const s = await stored(r.swapId);
    expect(s.recipient).toMatchObject({ specimen: null, text: "Nur Text" });
    expect(s.giver).toMatchObject({ text: "Nur Text" });
  });

  it("a repeated counter-offer changes nothing: no second change instant, no notice", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 3");
    const mine = await sharedSpecimen(p.requester, "Mein Ableger 3");
    await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Gleich" });
    const first = (await stored(r.swapId)).giver?.at;
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Gleich" }),
    ).toEqual({ outcome: "ok", changed: false });
    expect((await stored(r.swapId)).giver?.at).toBe(first);
  });

  it("a change made before the giver sees the request is silent: no change instant, no notice", async () => {
    const p = await pair();
    const later = new Date(Date.now() + 30_000).toISOString();
    const r = await requested(p, "Gegen 4", later);
    const mine = await sharedSpecimen(p.requester, "Mein Ableger 4");
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Still" }),
    ).toEqual({ outcome: "ok", changed: true });
    expect((await stored(r.swapId)).giver?.changed).toBe(false);
    expect(await notices.due(p.giver, new Date())).toEqual([]);
  });

  it("a visible change is due for one notice of its own, and settling it records it once", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 5");
    await notices.settle(p.giver, await notices.due(p.giver, new Date()), "delivered");
    const mine = await sharedSpecimen(p.requester, "Mein Ableger 5");
    await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Neu" });
    const s = await stored(r.swapId);
    expect(s.giver?.changed).toBe(true);
    expect(await roster.due(new Date())).toContain(p.giver);
    const due = await notices.due(p.giver, new Date());
    expect(due).toEqual([
      expect.objectContaining({ swapId: r.swapId, newRequest: false, changedAt: s.giver?.at }),
    ]);
    await notices.settle(p.giver, due, "delivered");
    expect((await stored(r.swapId)).giver?.notice).toBe("delivered");
    expect(await notices.due(p.giver, new Date())).toEqual([]);
    expect(await roster.due(new Date())).not.toContain(p.giver);
  });

  it("a change replaced by a later change is not recorded as sent by the earlier notice", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 6");
    await notices.settle(p.giver, await notices.due(p.giver, new Date()), "delivered");
    const mine = await sharedSpecimen(p.requester, "Mein Ableger 6");
    await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Erste" });
    const earlier = await notices.due(p.giver, new Date());
    await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Zweite" });
    await notices.settle(p.giver, earlier, "delivered");
    const due = await notices.due(p.giver, new Date());
    expect(due).toHaveLength(1);
    expect(due[0]?.changedAt).not.toBe(earlier[0]?.changedAt);
  });

  it("a foreign account sees nothing of the change: no row of the swap and no notice", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 7");
    const cleo = randomUUID();
    accounts.push(cleo);
    await createAccountWithName(pool, cleo, "Cleo");
    const mine = await sharedSpecimen(p.requester, "Mein Ableger 7");
    await swaps.changeCounter(p.requester, r.swapId, { specimenId: mine, text: "Nur für dich" });
    expect((await swaps.list(cleo)).map((x) => x.swapId)).not.toContain(r.swapId);
    expect(await notices.due(cleo, new Date())).toEqual([]);
    expect(await swaps.changeCounter(cleo, r.swapId, { specimenId: null, text: "Fremd" })).toEqual({
      outcome: "not_found",
      changed: false,
    });
  });

  it("a request the giver accepted refuses the change with counter_closed and writes nothing", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 8");
    await swaps.answer(p.giver, r.swapId, { action: "accept", reason: null, proposal: null });
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: null, text: "Zu spät" }),
    ).toEqual({ outcome: "counter_closed", changed: false });
    expect(await row(p.requester, r.swapId)).toMatchObject({
      status: "accepted",
      counterText: null,
    });
    expect((await stored(r.swapId)).giver?.changed).toBe(false);
  });

  it("the giver cannot change the counter-offer: not_allowed, nothing written", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 9");
    expect(
      await swaps.changeCounter(p.giver, r.swapId, { specimenId: null, text: "Mein Wunsch" }),
    ).toEqual({ outcome: "not_allowed", changed: false });
    expect(await row(p.requester, r.swapId)).toMatchObject({ counterText: null });
  });

  it("an unknown request is not_found", async () => {
    const p = await pair();
    expect(
      await swaps.changeCounter(p.requester, randomUUID(), { specimenId: null, text: "Ins Leere" }),
    ).toEqual({ outcome: "not_found", changed: false });
  });

  it("a gift has no counter-offer: counter_not_allowed", async () => {
    const p = await pair();
    const r = await requested(p, "Geschenk 1", null, "give_away");
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: null, text: "Doch?" }),
    ).toEqual({ outcome: "counter_not_allowed", changed: false });
  });

  it("a specimen that is not shared is counter_not_shared, a specimen of the giver counter_unknown", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 10");
    const unshared = await createFixtureSpecimen(pool, p.requester, "Privat");
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: unshared, text: null }),
    ).toEqual({ outcome: "counter_not_shared", changed: false });
    const theirs = await sharedSpecimen(p.giver, "Fremd");
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: theirs, text: null }),
    ).toEqual({ outcome: "counter_unknown", changed: false });
  });

  it("a proposal of the giver is replaced by the requester's change", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 11");
    await swaps.answer(p.giver, r.swapId, {
      action: "propose",
      reason: null,
      proposal: "Lieber eine Aloe",
    });
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: null, text: "Mein Text" }),
    ).toEqual({ outcome: "ok", changed: true });
    for (const who of [p.requester, p.giver])
      expect(await row(who, r.swapId)).toMatchObject({ proposal: false, counterText: "Mein Text" });
  });

  it("after the friendship ended the request is canceled and the change is refused with friendship_ended", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 12");
    const link = (await friends.friends(p.giver)).find((f) => f.accountId === p.requester)
      ?.id as string;
    await friends.end(p.giver, link);
    expect(
      await swaps.changeCounter(p.requester, r.swapId, { specimenId: null, text: "Zu spät" }),
    ).toEqual({ outcome: "friendship_ended", changed: false });
    expect(await row(p.requester, r.swapId)).toMatchObject({
      status: "canceled",
      cause: "friendship_ended",
    });
  });

  it("an accept of the giver that commits first refuses the change with counter_closed; the accepted request keeps its counter-offer", async () => {
    const p = await pair();
    const r = await requested(p, "Gegen 13");
    let announce = (): void => undefined;
    const accepted = new Promise<void>((resolve) => {
      announce = resolve;
    });
    let openGate = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    // The giver's accept stays uncommitted until the gate opens: its row locks are held meanwhile (two connections).
    const accepting = withAccount(pool, p.giver, async (c) => {
      const res = await c.query<{ outcome: string }>(
        "select outcome from answer_swap($1, 'accept', null, null)",
        [r.swapId],
      );
      announce();
      await gate;
      return res.rows[0]?.outcome;
    });
    await Promise.race([accepted, accepting]);
    const changing = swaps.changeCounter(p.requester, r.swapId, {
      specimenId: null,
      text: "Zu spät",
    });
    try {
      // The change must wait for the giver's lock; a lock wait of the change is the race under test.
      let waiting = 0;
      for (let i = 0; i < 100 && waiting === 0; i++) {
        await new Promise((done) => setTimeout(done, 50));
        const w = await admin.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity
            where wait_event_type = 'Lock' and query like '%change_swap_counter%' and pid <> pg_backend_pid()`,
        );
        waiting = w.rows[0]?.n ?? 0;
      }
      expect(waiting).toBe(1);
    } finally {
      openGate();
    }
    expect(await accepting).toBe("ok");
    expect(await changing).toEqual({ outcome: "counter_closed", changed: false });
    expect(await row(p.requester, r.swapId)).toMatchObject({
      status: "accepted",
      counterText: null,
    });
    expect((await stored(r.swapId)).giver?.changed).toBe(false);
  });
  it("US-SOZ-10 a withdraw and a change of the same request at the same time end without 40P01: one has its domain outcome", async () => {
    // Both paths lock the giver's row first (issue 3029); two connections, repeated to hit the timing window.
    for (let i = 0; i < 20; i++) {
      const p = await pair();
      const r = await requested(p, `Wettlauf ${i}`);
      const [changed, withdrawn] = await Promise.allSettled([
        swaps.changeCounter(p.requester, r.swapId, { specimenId: null, text: `Text ${i}` }),
        swaps.answer(p.requester, r.swapId, { action: "withdraw", reason: null, proposal: null }),
      ]);
      expect(changed.status, `change ${i}`).toBe("fulfilled");
      expect(withdrawn.status, `withdraw ${i}`).toBe("fulfilled");
      const outcome = (changed as PromiseFulfilledResult<{ outcome: string }>).value.outcome;
      expect(["ok", "counter_closed"]).toContain(outcome);
      expect(await row(p.requester, r.swapId)).toMatchObject({ status: "withdrawn" });
    }
  });
});
