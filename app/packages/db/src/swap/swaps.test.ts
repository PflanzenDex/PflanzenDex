import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createAccountWithName,
  createFixtureSpecimen,
  createNamedSpecies,
  createSuperuserOwnerDatabase,
  deleteAccountsWithCatalog,
  type FixtureSpeciesStatus,
  type SuperuserOwnerDatabase,
} from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { MeasurementsPostgres, TreatmentsPostgres } from "../care/index.ts";
import { SpecimenPostgres } from "../collection/index.ts";
import { FriendsPostgres, SharingPostgres } from "../social/index.ts";
import { OffersPostgres, SwapsPostgres, type SwapRow } from "./index.ts";

// US-SOZ-09, DM-SOZ-03, ADR 0012, P-04, P-05: offers of friends and requests (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: cross-tenant observation and cleanup (#294)
let swaps: SwapsPostgres;
let offers: OffersPostgres;
let sharing: SharingPostgres;
let friends: FriendsPostgres;
const [anna, ben, cleo, dora] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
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
  return (await friends.friends(a)).find((f) => f.accountId === b)?.id as string;
}
const specimen = (owner: string, name: string) => createFixtureSpecimen(pool, owner, name);
/** The fixed text for a species that is not approved (`UNKNOWN_SPECIES_NAME` in core; `unknown_species_name()` in SQL). */
const UNKNOWN_SPECIES = "unbekannte Art";
/** The name of the approved example species of the fixtures (`createFixtureReviewedSpeciesAt`). */
const APPROVED_SPECIES = "Fixtureus approbatus";
/** An open offer of `owner`, shared with friends (the precondition of an offer, US-SOZ-08). */
async function offer(
  owner: string,
  name: string,
  mode: "swap" | "give_away" = "swap",
  share = true,
) {
  const s = await specimen(owner, name);
  if (share) await sharing.set(owner, s, true, false);
  const o = (await offers.create(owner, {
    specimenId: s,
    type: "cutting",
    mode,
    wish: null,
    note: null,
  })) as { id: string };
  return { specimenId: s, offerId: o.id };
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  swaps = new SwapsPostgres(pool);
  offers = new OffersPostgres(pool);
  sharing = new SharingPostgres(pool);
  friends = new FriendsPostgres(pool);
  for (const id of [anna, ben, cleo, dora])
    await createAccountWithName(pool, id, `N-${id.slice(0, 4)}`);
  await befriend(anna, ben);
  await befriend(anna, cleo);
});
afterAll(async () => {
  await deleteAccountsWithCatalog([anna, ben, cleo, dora]);
  await pool.end();
  await admin.end();
});

describe("US-SOZ-09 the open offers of friends", () => {
  it("NFR-12 hasAny says whether the account has a swap request, and only its own (P-04)", async () => {
    const o = await offer(anna, "Fuer hasAny");
    const r = await swaps.request(ben, o.offerId, { specimenId: null, text: "Gern" });
    expect(r).toBeTruthy();
    expect(await swaps.hasAny(ben)).toBe(true);
    expect(await swaps.hasAny(randomUUID())).toBe(false);
  });

  it("a friend sees the open, shared offers of the other side with the name it stored, newest first, never the own ones", async () => {
    const first = await offer(anna, "Freundesangebot 1");
    const second = await offer(anna, "Freundesangebot 2", "give_away");
    const seen = await swaps.friendOffers(ben);
    expect(seen.map((o) => o.offerId)).toEqual(
      expect.arrayContaining([first.offerId, second.offerId]),
    );
    expect(seen.find((o) => o.offerId === second.offerId)).toMatchObject({
      ownerId: anna,
      ownerName: `N-${anna.slice(0, 4)}`,
      specimenId: second.specimenId,
      mode: "give_away",
      photosShared: false,
    });
    expect(seen.filter((o) => o.ownerId === ben)).toEqual([]);
    expect((await swaps.friendOffers(anna)).map((o) => o.offerId)).not.toContain(first.offerId);
  });

  it("a stranger sees nothing, and nothing is read through the table (P-05)", async () => {
    const o = await offer(anna, "Nur Freunden");
    expect((await swaps.friendOffers(dora)).map((x) => x.offerId)).not.toContain(o.offerId);
    const direct = await withAccount(pool, ben, (c) =>
      c.query("select id from offer where id = $1", [o.offerId]),
    );
    expect(direct.rows).toEqual([]);
  });

  it("an offer whose specimen is not shared and a withdrawn one stay hidden", async () => {
    const unshared = await offer(anna, "Nicht geteilt", "swap", false);
    const gone = await offer(anna, "Zurückgezogen");
    await offers.withdraw(anna, gone.offerId);
    const ids = (await swaps.friendOffers(ben)).map((o) => o.offerId);
    expect(ids).not.toContain(unshared.offerId);
    expect(ids).not.toContain(gone.offerId);
  });

  it("the account is restored after reading, so the caller keeps its own context", async () => {
    await withAccount(pool, ben, async (c) => {
      await c.query("select * from friend_offers()");
      const me = await c.query("select current_setting('app.account_id') as id");
      expect(me.rows[0].id).toBe(ben);
    });
  });
});

describe("US-SOZ-09 requesting an offer", () => {
  it("creates both sides in one transaction: each sees exactly its own row, with the data that outlives the offer", async () => {
    const o = await offer(anna, "Anfrage 1");
    const r = await swaps.request(ben, o.offerId, {
      specimenId: null,
      text: "Gern gegen einen Ableger",
    });
    expect(r.outcome).toBe("requested");
    const mine = (await swaps.list(ben)).find((s) => s.swapId === r.swapId);
    const theirs = (await swaps.list(anna)).find((s) => s.swapId === r.swapId);
    expect(mine).toMatchObject({
      role: "recipient",
      otherId: anna,
      otherName: `N-${anna.slice(0, 4)}`,
      offerId: o.offerId,
      status: "requested",
      counterText: "Gern gegen einen Ableger",
      type: "cutting",
      mode: "swap",
    });
    expect(theirs).toMatchObject({
      role: "giver",
      otherId: ben,
      otherName: `N-${ben.slice(0, 4)}`,
      offerId: o.offerId,
      status: "requested",
    });
    expect((await swaps.list(cleo)).find((s) => s.swapId === r.swapId)).toBeUndefined();
    const count = await admin.query("select count(*)::int as n from swap where swap_id = $1", [
      r.swapId,
    ]);
    expect(count.rows[0].n).toBe(2);
  });

  it("only one open request per offer from the same account; another friend may request it too", async () => {
    const o = await offer(anna, "Anfrage 2");
    expect((await swaps.request(ben, o.offerId, { specimenId: null, text: null })).outcome).toBe(
      "requested",
    );
    expect((await swaps.request(ben, o.offerId, { specimenId: null, text: null })).outcome).toBe(
      "already_requested",
    );
    expect((await swaps.request(cleo, o.offerId, { specimenId: null, text: null })).outcome).toBe(
      "requested",
    );
  });

  it("the own offer cannot be requested", async () => {
    const o = await offer(anna, "Eigenes Angebot");
    expect(await swaps.request(anna, o.offerId, { specimenId: null, text: null })).toEqual({
      outcome: "own_offer",
      swapId: null,
    });
  });

  it("a stranger, an unknown id, an unshared specimen and a withdrawn offer all look like 'unknown' and write nothing", async () => {
    const shared = await offer(anna, "Anfrage 3");
    const unshared = await offer(anna, "Anfrage 4", "swap", false);
    const withdrawn = await offer(anna, "Anfrage 5");
    await offers.withdraw(anna, withdrawn.offerId);
    const before = await admin.query("select count(*)::int as n from swap");
    expect(
      (await swaps.request(dora, shared.offerId, { specimenId: null, text: null })).outcome,
    ).toBe("offer_unknown");
    expect((await swaps.request(ben, randomUUID(), { specimenId: null, text: null })).outcome).toBe(
      "offer_unknown",
    );
    expect(
      (await swaps.request(ben, unshared.offerId, { specimenId: null, text: null })).outcome,
    ).toBe("offer_unknown");
    expect(
      (await swaps.request(ben, withdrawn.offerId, { specimenId: null, text: null })).outcome,
    ).toBe("not_open");
    const after = await admin.query("select count(*)::int as n from swap");
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("a counter-offer must be an own, active, shared specimen and only for the mode swap", async () => {
    const swapOffer = await offer(anna, "Anfrage 6");
    const gift = await offer(anna, "Anfrage 7", "give_away");
    const mineShared = await specimen(ben, "Mein Gegenangebot");
    await sharing.set(ben, mineShared, true, false);
    const mineSecret = await specimen(ben, "Privat");
    const annasOwn = await specimen(anna, "Annas");
    expect(
      (await swaps.request(ben, swapOffer.offerId, { specimenId: mineSecret, text: null })).outcome,
    ).toBe("counter_not_shared");
    expect(
      (await swaps.request(ben, swapOffer.offerId, { specimenId: annasOwn, text: null })).outcome,
    ).toBe("counter_unknown");
    expect(
      (await swaps.request(ben, gift.offerId, { specimenId: mineShared, text: null })).outcome,
    ).toBe("counter_not_allowed");
    expect(
      (await swaps.request(ben, gift.offerId, { specimenId: null, text: "Tausch?" })).outcome,
    ).toBe("counter_not_allowed");
    // The specimen carries the species of the fixtures, approved for every keeper: the counter-offer shows that species
    // name, never the stored name "Mein Gegenangebot" (US-SOZ-04).
    const ok = await swaps.request(ben, swapOffer.offerId, { specimenId: mineShared, text: null });
    expect(ok.outcome).toBe("requested");
    expect((await swaps.list(ben)).find((s) => s.swapId === ok.swapId)).toMatchObject({
      counterName: APPROVED_SPECIES,
    });
    expect((await swaps.list(anna)).find((s) => s.swapId === ok.swapId)).toMatchObject({
      counterName: APPROVED_SPECIES,
    });
  });

  it("after the friendship ended nothing is offered or requestable any more", async () => {
    const o = await offer(anna, "Anfrage 8");
    const link = await befriend(anna, dora);
    expect((await swaps.friendOffers(dora)).map((x) => x.offerId)).toContain(o.offerId);
    await friends.end(anna, link);
    expect((await swaps.friendOffers(dora)).map((x) => x.offerId)).not.toContain(o.offerId);
    expect((await swaps.request(dora, o.offerId, { specimenId: null, text: null })).outcome).toBe(
      "offer_unknown",
    );
  });
});

// US-SOZ-04, US-SOZ-09, issue 2717: an offer or a counter-offer shows the OTHER keeper only
// the species name. An approved species (curated, reviewed) shows its display name (German, else Latin) without a marker; a
// private proposal (also a rejected one) shows no species name on the recipient's row, and the giver's row shows
// "unbekannte Art" for the counter-offer. The stored name of a specimen and its marker never reach the other keeper (P-05,
// FR-BES-11). What a keeper brought into the swap stays on the keeper's own row: the giver's row holds the real
// species of the offer, the recipient's row the display name of its own counter species.
describe("US-SOZ-04 US-SOZ-09 a swap request shares only the species name", () => {
  const tag = randomUUID().slice(0, 6);
  let n = 0;
  type Named = Awaited<ReturnType<typeof species>>;
  /** A species of `owner`; the names carry the run tag, so nothing else in the shared database holds them. */
  async function species(owner: string, status: FixtureSpeciesStatus, withGerman = true) {
    const i = ++n;
    const latin = `Namus ${status}${i} ${tag}`;
    const german = withGerman ? `Namensart ${status}${i} ${tag}` : null;
    const id = await createNamedSpecies(admin, owner, { latin, german }, status);
    return { id, latin, german, shown: german ?? latin };
  }
  /** A shared specimen as the keeper stored it: the species name and the marker (DM-BES-03). */
  async function shared(owner: string, sp: Named) {
    const marker = `Marke ${++n} ${tag}`;
    const name = `${sp.shown} – ${marker}`;
    const made = await new SpecimenPostgres(pool).create(owner, {
      speciesId: sp.id,
      name,
      marker,
      locationId: null,
      caughtAt: "2026-10-03",
    });
    if (typeof made === "string") throw new Error(made);
    await sharing.set(owner, made.id, true, false);
    return { id: made.id, name, marker };
  }
  async function offered(owner: string, sp: Named) {
    const s = await shared(owner, sp);
    const o = (await offers.create(owner, {
      specimenId: s.id,
      type: "cutting",
      mode: "swap",
      wish: null,
      note: null,
    })) as { id: string };
    return { ...s, offerId: o.id };
  }
  /** Both rows of a swap as their keepers read them (`list`), the giver's (Anna) first. */
  const sides = async (swapId: string | null) => {
    const find = async (user: string) =>
      (await swaps.list(user)).find((x) => x.swapId === swapId) as SwapRow;
    return [await find(anna), await find(ben)] as const;
  };
  const text = (value: unknown) => JSON.stringify(value);

  it.each(["reviewed", "curated"] as const)(
    "US-SOZ-04 SN-1 an offer of an approved species (%s) shows both keepers its names, never the marker or the stored name",
    async (status) => {
      const sp = await species(anna, status);
      const o = await offered(anna, sp);
      const r = await swaps.request(ben, o.offerId, { specimenId: null, text: null });
      expect(r.outcome).toBe("requested");
      const rows = await sides(r.swapId);
      for (const row of rows)
        expect(row).toMatchObject({ speciesLatin: sp.latin, speciesGerman: sp.german });
      expect(text(rows)).not.toContain(o.marker);
      expect(text(rows)).not.toContain(o.name);
    },
  );

  it.each(["proposal", "rejected"] as const)(
    "US-SOZ-04 SN-1 an offer of a private species (%s) keeps its species on the giver's own row and shows the recipient none, no stored name, no marker",
    async (status) => {
      const sp = await species(anna, status);
      const o = await offered(anna, sp);
      const r = await swaps.request(ben, o.offerId, { specimenId: null, text: null });
      expect(r.outcome).toBe("requested");
      const [giver, recipient] = await sides(r.swapId);
      // The giver's own card still shows the species; the recipient's row has none.
      expect(giver).toMatchObject({ speciesLatin: sp.latin, speciesGerman: sp.german });
      expect(recipient).toMatchObject({ speciesLatin: null, speciesGerman: null });
      for (const secret of [sp.latin, sp.german as string, o.name, o.marker])
        expect(text(recipient)).not.toContain(secret);
      for (const secret of [o.name, o.marker]) expect(text(giver)).not.toContain(secret);
    },
  );

  it.each([
    ["reviewed", true],
    ["curated", false],
  ] as const)(
    "US-SOZ-04 SN-2 a counter-offer of an approved species (%s, German name: %s) shows both keepers only the species name, without the marker",
    async (status, withGerman) => {
      const o = await offered(anna, await species(anna, "reviewed"));
      const sp = await species(ben, status, withGerman);
      const mine = await shared(ben, sp);
      const r = await swaps.request(ben, o.offerId, { specimenId: mine.id, text: "Gern tauschen" });
      expect(r.outcome).toBe("requested");
      const rows = await sides(r.swapId);
      for (const row of rows)
        expect(row).toMatchObject({ counterName: sp.shown, counterText: "Gern tauschen" });
      expect(text(rows)).not.toContain(mine.marker);
      expect(text(rows)).not.toContain(mine.name);
    },
  );

  it.each(["proposal", "rejected"] as const)(
    'US-SOZ-04 SN-2 a counter-offer of a private species (%s) shows the giver "unbekannte Art" and keeps the species name on the requester\'s own row, no marker',
    async (status) => {
      const o = await offered(anna, await species(anna, "reviewed"));
      const sp = await species(ben, status);
      const mine = await shared(ben, sp);
      const r = await swaps.request(ben, o.offerId, { specimenId: mine.id, text: null });
      expect(r.outcome).toBe("requested");
      const [giver, recipient] = await sides(r.swapId);
      expect(giver.counterName).toBe(UNKNOWN_SPECIES);
      // The requester's own card still names the species of its own counter-offer.
      expect(recipient.counterName).toBe(sp.shown);
      for (const secret of [sp.latin, sp.german as string, mine.name, mine.marker])
        expect(text(giver)).not.toContain(secret);
      for (const secret of [mine.name, mine.marker]) expect(text(recipient)).not.toContain(secret);
    },
  );

  it("US-SOZ-04 SN-3 no stored column of either row holds a name or marker of the other keeper, also after the giver accepts or proposes something else", async () => {
    const sp = await species(anna, "proposal");
    const o = await offered(anna, sp);
    const cs = await species(ben, "proposal");
    const mine = await shared(ben, cs);
    const stored = async (swapId: string, account: string) =>
      (
        await admin.query("select * from swap where swap_id = $1 and account_id = $2", [
          swapId,
          account,
        ])
      ).rows[0];
    const annaSecrets = [sp.latin, sp.german as string, o.name, o.marker];
    const benSecrets = [cs.latin, cs.german as string, mine.name, mine.marker];
    const noCrossLeak = async (swapId: string) => {
      for (const secret of annaSecrets)
        expect(text(await stored(swapId, ben))).not.toContain(secret);
      for (const secret of benSecrets)
        expect(text(await stored(swapId, anna))).not.toContain(secret);
      // No row stores a marker or a stored specimen name, not even the keeper's own (only species names are kept).
      for (const account of [anna, ben])
        for (const secret of [o.name, o.marker, mine.name, mine.marker])
          expect(text(await stored(swapId, account))).not.toContain(secret);
    };
    const r = await swaps.request(ben, o.offerId, {
      specimenId: mine.id,
      text: "Und etwas Dünger",
    });
    await noCrossLeak(r.swapId as string);
    await swaps.answer(anna, r.swapId as string, {
      action: "accept",
      reason: null,
      proposal: null,
    });
    await noCrossLeak(r.swapId as string);
    const other = await offered(anna, await species(anna, "reviewed"));
    const again = await swaps.request(ben, other.offerId, { specimenId: mine.id, text: null });
    await swaps.answer(anna, again.swapId as string, {
      action: "propose",
      reason: null,
      proposal: "Lieber eine Aloe",
    });
    for (const user of [anna, ben])
      expect((await swaps.list(user)).find((x) => x.swapId === again.swapId)).toMatchObject({
        counterName: null,
        counterText: "Lieber eine Aloe",
      });
    await noCrossLeak(again.swapId as string);
  });
});

describe("US-SOZ-10 answering a swap request", () => {
  /** A request of `by` for a fresh offer of Anna; `counter` is free text. */
  async function requested(
    by = ben,
    name = `Antwort ${randomUUID().slice(0, 6)}`,
    mode: "swap" | "give_away" = "swap",
  ) {
    const o = await offer(anna, name, mode);
    const r = await swaps.request(by, o.offerId, { specimenId: null, text: null });
    return { ...o, swapId: r.swapId as string, by };
  }
  const row = async (user: string, swapId: string) =>
    (await swaps.list(user)).find((s) => s.swapId === swapId);
  const offerStatus = async (offerId: string) =>
    (await admin.query("select status from offer where id = $1", [offerId])).rows[0]
      .status as string;

  it("accepting reserves the offer, shows the state on both sides and takes the offer off the exchange list", async () => {
    const r = await requested();
    expect(
      await swaps.answer(anna, r.swapId, { action: "accept", reason: null, proposal: null }),
    ).toEqual({
      outcome: "ok",
      status: "accepted",
    });
    expect((await row(anna, r.swapId))?.status).toBe("accepted");
    expect((await row(ben, r.swapId))?.status).toBe("accepted");
    expect(await offerStatus(r.offerId)).toBe("reserved");
    expect((await swaps.friendOffers(cleo)).map((o) => o.offerId)).not.toContain(r.offerId);
  });

  it("accepting declines the other open requests for the same offer automatically, with the cause 'already given'", async () => {
    const first = await requested(ben);
    const second = await swaps.request(cleo, first.offerId, { specimenId: null, text: null });
    await swaps.answer(anna, first.swapId, { action: "accept", reason: null, proposal: null });
    expect(await row(cleo, second.swapId as string)).toMatchObject({
      status: "declined",
      cause: "already_given",
    });
    expect(await row(anna, second.swapId as string)).toMatchObject({
      status: "declined",
      cause: "already_given",
    });
    expect((await row(ben, first.swapId))?.status).toBe("accepted");
  });

  it("declining records the optional reason on both sides, the offer stays open", async () => {
    const r = await requested();
    expect(
      await swaps.answer(anna, r.swapId, { action: "decline", reason: "Zu klein", proposal: null }),
    ).toEqual({
      outcome: "ok",
      status: "declined",
    });
    expect(await row(ben, r.swapId)).toMatchObject({
      status: "declined",
      reason: "Zu klein",
      cause: null,
    });
    expect(await offerStatus(r.offerId)).toBe("open");
    expect((await swaps.request(ben, r.offerId, { specimenId: null, text: null })).outcome).toBe(
      "requested",
    );
  });

  it("proposing something else replaces the counter-offer on both sides and keeps the request open", async () => {
    const r = await requested();
    await swaps.answer(anna, r.swapId, {
      action: "propose",
      reason: null,
      proposal: "Lieber eine Aloe",
    });
    for (const user of [anna, ben])
      expect(await row(user, r.swapId)).toMatchObject({
        status: "requested",
        counterText: "Lieber eine Aloe",
        proposal: true,
      });
  });

  it("the requester withdraws a request or an acceptance; an acceptance gives the offer back", async () => {
    const plain = await requested();
    expect(
      await swaps.answer(ben, plain.swapId, { action: "withdraw", reason: null, proposal: null }),
    ).toEqual({
      outcome: "ok",
      status: "withdrawn",
    });
    expect((await row(anna, plain.swapId))?.status).toBe("withdrawn");
    const taken = await requested();
    await swaps.answer(anna, taken.swapId, { action: "accept", reason: null, proposal: null });
    await swaps.answer(ben, taken.swapId, { action: "withdraw", reason: null, proposal: null });
    expect(await offerStatus(taken.offerId)).toBe("open");
    expect((await swaps.friendOffers(cleo)).map((o) => o.offerId)).toContain(taken.offerId);
  });

  it("the giver cancels an accepted swap and the offer is open again", async () => {
    const r = await requested();
    await swaps.answer(anna, r.swapId, { action: "accept", reason: null, proposal: null });
    expect(
      await swaps.answer(anna, r.swapId, {
        action: "cancel",
        reason: "Doch behalten",
        proposal: null,
      }),
    ).toEqual({
      outcome: "ok",
      status: "canceled",
    });
    expect(await row(ben, r.swapId)).toMatchObject({ status: "canceled", reason: "Doch behalten" });
    expect(await offerStatus(r.offerId)).toBe("open");
  });

  it("states only move forward: no accepting after declining, no declining after accepting; repeating holds", async () => {
    const r = await requested();
    await swaps.answer(anna, r.swapId, { action: "decline", reason: null, proposal: null });
    expect(
      (await swaps.answer(anna, r.swapId, { action: "accept", reason: null, proposal: null }))
        .outcome,
    ).toBe("wrong_state");
    expect(
      (await swaps.answer(anna, r.swapId, { action: "decline", reason: null, proposal: null }))
        .outcome,
    ).toBe("ok");
    const a = await requested();
    await swaps.answer(anna, a.swapId, { action: "accept", reason: null, proposal: null });
    expect(
      (await swaps.answer(anna, a.swapId, { action: "decline", reason: null, proposal: null }))
        .outcome,
    ).toBe("wrong_state");
    expect(
      (await swaps.answer(anna, a.swapId, { action: "accept", reason: null, proposal: null }))
        .outcome,
    ).toBe("ok");
    expect(
      (await swaps.answer(anna, a.swapId, { action: "propose", reason: null, proposal: "x" }))
        .outcome,
    ).toBe("wrong_state");
  });

  it("each side may do only its own actions; a stranger and an unknown id are not found (P-04)", async () => {
    const r = await requested();
    expect(
      (await swaps.answer(ben, r.swapId, { action: "accept", reason: null, proposal: null }))
        .outcome,
    ).toBe("not_allowed");
    expect(
      (await swaps.answer(anna, r.swapId, { action: "withdraw", reason: null, proposal: null }))
        .outcome,
    ).toBe("not_allowed");
    expect(
      (
        await swaps.answer(anna, r.swapId, {
          action: "explode" as never,
          reason: null,
          proposal: null,
        })
      ).outcome,
    ).toBe("not_allowed");
    expect(
      (await swaps.answer(cleo, r.swapId, { action: "decline", reason: null, proposal: null }))
        .outcome,
    ).toBe("not_found");
    expect(
      (await swaps.answer(anna, randomUUID(), { action: "accept", reason: null, proposal: null }))
        .outcome,
    ).toBe("not_found");
    expect((await row(anna, r.swapId))?.status).toBe("requested");
  });

  it("withdrawing the offer cancels its open and accepted requests on both sides", async () => {
    const a = await requested(ben);
    const b = await swaps.request(cleo, a.offerId, { specimenId: null, text: null });
    await offers.withdraw(anna, a.offerId);
    for (const [user, id] of [
      [ben, a.swapId],
      [cleo, b.swapId as string],
      [anna, b.swapId as string],
    ] as const)
      expect(await row(user, id)).toMatchObject({ status: "canceled", cause: "offer_withdrawn" });
    const c = await requested(ben);
    await swaps.answer(anna, c.swapId, { action: "accept", reason: null, proposal: null });
    await offers.withdraw(anna, c.offerId);
    expect(await row(ben, c.swapId)).toMatchObject({
      status: "canceled",
      cause: "offer_withdrawn",
    });
  });

  it("ending the friendship cancels the open swaps (hook) and an accepted one gives the offer back; the lazy check does the same", async () => {
    const link = await befriend(anna, dora);
    const hooked = await requested(dora);
    await swaps.answer(anna, hooked.swapId, { action: "accept", reason: null, proposal: null });
    const lazy = await requested(dora);
    await friends.end(anna, link);
    expect(await swaps.cancelOrphaned(anna)).toBeGreaterThanOrEqual(1);
    expect(await row(dora, hooked.swapId)).toMatchObject({
      status: "canceled",
      cause: "friendship_ended",
    });
    expect(await offerStatus(hooked.offerId)).toBe("open");
    expect(await swaps.cancelOrphaned(anna)).toBe(0);
    // `lazy` was still requested when the friendship ended: a transition notices and cancels instead.
    expect((await row(anna, lazy.swapId))?.status).toBe("canceled");
  });

  it("the lazy check: a transition after the friendship ended answers friendship_ended and writes the cancelation", async () => {
    const link = await befriend(anna, dora);
    const r = await requested(dora);
    await friends.end(anna, link);
    expect(
      await swaps.answer(anna, r.swapId, { action: "accept", reason: null, proposal: null }),
    ).toEqual({
      outcome: "friendship_ended",
      status: "canceled",
    });
    expect(await row(dora, r.swapId)).toMatchObject({
      status: "canceled",
      cause: "friendship_ended",
    });
    expect(await offerStatus(r.offerId)).toBe("open");
  });
});

describe("US-SOZ-11 the handover in one transaction", () => {
  const suffix = () => randomUUID().slice(0, 6);
  /** An accepted swap of a fresh offer of Anna, requested by `by`. */
  async function accepted(by = ben) {
    const o = await offer(anna, `Übergabe ${suffix()}`);
    const r = await swaps.request(by, o.offerId, { specimenId: null, text: null });
    await swaps.answer(anna, r.swapId as string, {
      action: "accept",
      reason: null,
      proposal: null,
    });
    return { ...o, swapId: r.swapId as string, by };
  }
  const row = async (user: string, swapId: string) =>
    (await swaps.list(user)).find((s) => s.swapId === swapId);
  const specimenOf = async (owner: string, id: string) =>
    new SpecimenPostgres(pool).find(owner, id);

  /** What core does, in the same order: confirm, and as the second one archive, create, finish. */
  async function confirmAs(
    user: string,
    a: Awaited<ReturnType<typeof accepted>>,
    opts: { name?: string; marker?: string | null } = {},
  ) {
    return swaps.handover(user, async (s) => {
      const ctx = await s.confirm(a.swapId, opts.marker ?? null);
      if (ctx.outcome !== "ok" || !ctx.both)
        return { commit: true, value: { ctx, received: null as string | null } };
      const giver = ctx.role === "giver" ? user : (ctx.otherId as string);
      const recipient = ctx.role === "giver" ? (ctx.otherId as string) : user;
      const given = await s.giverSpecimen(giver, ctx.specimenId as string);
      await s.archiveGiven(giver, a.specimenId, "Getauscht mit Test", "2026-10-10");
      const made = await s.createReceived(
        recipient,
        {
          speciesId: (given as { speciesId: string }).speciesId,
          name: opts.name ?? `Erhalten ${suffix()}`,
          marker: ctx.marker,
          locationId: null,
          caughtAt: "2026-10-10",
          status: "cutting",
        },
        [],
      );
      await s.finish(a.swapId, a.specimenId, made.id);
      return { commit: true, value: { ctx, received: made.id } };
    });
  }

  it("one confirmation alone changes nothing in the collection; the second completes it for both sides", async () => {
    const a = await accepted();
    const first = (await confirmAs(ben, a)) as { ctx: { both: boolean }; received: string | null };
    expect([first.ctx.both, first.received]).toEqual([false, null]);
    expect((await specimenOf(anna, a.specimenId))?.status).not.toBe("archived");
    expect(await row(ben, a.swapId)).toMatchObject({
      status: "accepted",
      confirmedRecipient: true,
      confirmedGiver: false,
    });
    const second = (await confirmAs(anna, a)) as { ctx: { both: boolean }; received: string };
    expect(second.ctx.both).toBe(true);
    expect(await specimenOf(anna, a.specimenId)).toMatchObject({
      status: "archived",
      archivedReason: "Getauscht mit Test",
    });
    expect(await specimenOf(ben, second.received)).toMatchObject({
      status: "cutting",
      locationId: null,
      caughtAt: "2026-10-10",
    });
    expect(await specimenOf(anna, second.received)).toBeNull();
    expect(await row(anna, a.swapId)).toMatchObject({
      status: "handed_over",
      givenSpecimenId: a.specimenId,
    });
    expect(await row(ben, a.swapId)).toMatchObject({
      status: "handed_over",
      receivedSpecimenId: second.received,
    });
    expect(
      (await admin.query("select status from offer where id = $1", [a.offerId])).rows[0].status,
    ).toBe("handed_over");
  });

  it("US-BES-07 US-SOZ-11 the recipient confirms first and the giver completes: the answer names the recipient, not the giver", async () => {
    const a = await accepted();
    const giverName = `N-${anna.slice(0, 4)}`;
    const recipientName = `N-${ben.slice(0, 4)}`;
    // Precondition: the two names differ, so a swapped branch of the CASE cannot pass unnoticed.
    expect(recipientName).not.toBe(giverName);
    const asRecipient = await swaps.handover(ben, async (s) => ({
      commit: true,
      value: await s.confirm(a.swapId, null),
    }));
    const asGiver = await swaps.handover(anna, async (s) => ({
      commit: true,
      value: await s.confirm(a.swapId, null),
    }));
    expect(asRecipient).toMatchObject({ role: "recipient", both: false, recipientName });
    expect(asGiver).toMatchObject({ role: "giver", both: true, recipientName });
  });

  it("US-BES-07 US-SOZ-11 the giver confirms first and the recipient completes: the completing answer names the recipient, not the giver", async () => {
    const a = await accepted();
    const giverName = `N-${anna.slice(0, 4)}`;
    const recipientName = `N-${ben.slice(0, 4)}`;
    // Precondition: the two names differ, so a swapped branch of the CASE cannot pass unnoticed.
    expect(recipientName).not.toBe(giverName);
    const asGiver = await swaps.handover(anna, async (s) => ({
      commit: true,
      value: await s.confirm(a.swapId, null),
    }));
    const asRecipient = await swaps.handover(ben, async (s) => ({
      commit: true,
      value: await s.confirm(a.swapId, null),
    }));
    expect(asGiver).toMatchObject({ role: "giver", both: false });
    // The completing call takes the name from the giver's row (`their_name`), the branch the other order does not reach.
    expect(asRecipient).toMatchObject({ role: "recipient", both: true, recipientName });
    expect(asRecipient).not.toMatchObject({ recipientName: giverName });
  });

  it("the recipient starts with an empty history: nothing but the species is passed on", async () => {
    const a = await accepted();
    await confirmAs(anna, a);
    const done = (await confirmAs(ben, a)) as { received: string };
    const treatments = new TreatmentsPostgres(pool);
    expect(await new MeasurementsPostgres(pool).list(ben, done.received)).toEqual([]);
    expect(await treatments.done(ben, done.received)).toEqual([]);
    expect((await treatments.open(ben, [done.received])).get(done.received) ?? []).toEqual([]);
  });

  it("a refused step rolls everything back: the swap stays accepted, nobody's collection changed, the confirmation is not kept", async () => {
    const a = await accepted();
    await confirmAs(ben, a);
    const taken = `Besetzt ${suffix()}`;
    await specimen(ben, taken);
    const refused = await confirmAs(anna, a, { name: taken });
    expect(refused).toEqual({ refused: "name_taken" });
    expect((await specimenOf(anna, a.specimenId))?.status).not.toBe("archived");
    expect(await row(anna, a.swapId)).toMatchObject({
      status: "accepted",
      confirmedGiver: false,
      confirmedRecipient: true,
    });
    expect(await row(ben, a.swapId)).toMatchObject({ status: "accepted" });
    expect(
      (await admin.query("select status from offer where id = $1", [a.offerId])).rows[0].status,
    ).toBe("reserved");
    expect(((await confirmAs(anna, a)) as { received: string | null }).received).toBeTruthy();
  });

  it("repeating a confirmation changes nothing, a completed handover answers already_handed_over", async () => {
    const a = await accepted();
    await confirmAs(ben, a);
    expect(((await confirmAs(ben, a)) as { ctx: { outcome: string } }).ctx.outcome).toBe("ok");
    await confirmAs(anna, a);
    expect(((await confirmAs(anna, a)) as { ctx: { outcome: string } }).ctx.outcome).toBe(
      "already_handed_over",
    );
  });

  it("only an accepted swap can be handed over; a stranger and an unknown id are not found (P-04); the friendship is checked", async () => {
    const o = await offer(anna, `Nicht angenommen ${suffix()}`);
    const r = await swaps.request(ben, o.offerId, { specimenId: null, text: null });
    const waiting = { ...o, swapId: r.swapId as string, by: ben };
    expect(((await confirmAs(ben, waiting)) as { ctx: { outcome: string } }).ctx.outcome).toBe(
      "wrong_state",
    );
    const a = await accepted();
    expect(((await confirmAs(cleo, a)) as { ctx: { outcome: string } }).ctx.outcome).toBe(
      "not_found",
    );
    const link = await befriend(anna, dora);
    const b = await accepted(dora);
    await friends.end(anna, link);
    expect(((await confirmAs(dora, b)) as { ctx: { outcome: string } }).ctx.outcome).toBe(
      "friendship_ended",
    );
    expect((await row(anna, b.swapId))?.status).toBe("canceled");
  });

  it("finish_handover refuses a swap that is not confirmed by both sides", async () => {
    const a = await accepted();
    const ok = await swaps.handover(anna, async (s) => ({
      commit: true,
      value: await s.finish(a.swapId, a.specimenId, randomUUID()),
    }));
    expect(ok).toBe(false);
  });

  it("the steps read the recipient's specimens and refuse what cannot be done: a gone specimen, a taken marker, an unknown species", async () => {
    const a = await accepted();
    await specimen(ben, "x");
    const mineBen = await new SpecimenPostgres(pool).list(ben);
    const result = await swaps.handover(anna, async (s) => {
      expect((await s.recipientSpecimens(ben)).map((z) => z.id)).toEqual(mineBen.map((z) => z.id));
      return { commit: false, value: "read" };
    });
    expect(result).toBe("read");
    const gone = await swaps.handover(anna, async (s) => {
      await s.archiveGiven(anna, a.specimenId, "x", "2026-10-10");
      await s.archiveGiven(anna, a.specimenId, "x", "2026-10-10");
      return { commit: true, value: "done" };
    });
    expect(gone).toEqual({ refused: "specimen_gone" });
    expect((await specimenOf(anna, a.specimenId))?.status).not.toBe("archived");
    const base = await specimenOf(anna, a.specimenId);
    const species = (base as { speciesId: string }).speciesId;
    const rival = await swaps.handover(anna, async (s) => {
      await s.createReceived(
        ben,
        {
          speciesId: species,
          name: `Marke ${suffix()}`,
          marker: "gleich",
          locationId: null,
          caughtAt: null,
        },
        [],
      );
      await s.createReceived(
        ben,
        {
          speciesId: species,
          name: `Marke ${suffix()}`,
          marker: "gleich",
          locationId: null,
          caughtAt: null,
        },
        [],
      );
      return { commit: true, value: "done" };
    });
    expect(rival).toEqual({ refused: "marker_taken" });
    const unknown = await swaps.handover(anna, async (s) => {
      await s.createReceived(
        ben,
        {
          speciesId: randomUUID(),
          name: `Art ${suffix()}`,
          marker: null,
          locationId: null,
          caughtAt: null,
        },
        [],
      );
      return { commit: true, value: "done" };
    });
    expect(unknown).toEqual({ refused: "species_unknown" });
  });

  it("an unexpected database error is not hidden: it rolls back and is thrown (P-10)", async () => {
    await expect(
      swaps.handover(anna, async (s) => ({
        commit: true,
        value: await s.finish("not-a-uuid", randomUUID(), randomUUID()),
      })),
    ).rejects.toThrow();
  });

  it("US-SOZ-13 the provenance of a received specimen names the giver as stored and the handover instant; nothing for others", async () => {
    const a = await accepted();
    await confirmAs(anna, a);
    const done = (await confirmAs(ben, a)) as { received: string };
    const own = await specimen(ben, `Eigenes ${suffix()}`);
    const p = await swaps.provenanceFor(ben, [done.received, own, a.specimenId]);
    expect([...p.keys()]).toEqual([done.received]);
    expect(p.get(done.received)).toMatchObject({ from: `N-${anna.slice(0, 4)}` });
    expect(p.get(done.received)?.date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await swaps.provenanceFor(anna, [done.received])).size).toBe(0);
    expect((await swaps.provenanceFor(ben, [])).size).toBe(0);
  });
});

// #891: the `security definer` functions must give the same answer when the owner of the tables bypasses row security
// (a superuser: the cluster user of the Docker image and of `make dev`). A scratch database owned by the superuser.
describe("US-SOZ-09 / US-TAU-03 requesting a friend's offer with a superuser as table owner (#891)", () => {
  const [clara, benno, fremd] = [randomUUID(), randomUUID(), randomUUID()];
  let db: SuperuserOwnerDatabase;
  let su: Pool;
  beforeAll(async () => {
    db = await createSuperuserOwnerDatabase("swap");
    su = db.pool;
    for (const id of [clara, benno, fremd])
      await createAccountWithName(su, id, `S-${id.slice(0, 4)}`);
  });
  afterAll(async () => {
    await db.drop();
  });

  async function suOffer(owner: string, name: string) {
    const s = await createFixtureSpecimen(su, owner, name, su);
    await new SharingPostgres(su).set(owner, s, true, false);
    return (await new OffersPostgres(su).create(owner, {
      specimenId: s,
      type: "cutting",
      mode: "swap",
      wish: null,
      note: null,
    })) as { id: string };
  }

  /** Clara and Benno become friends once for the tests of this block. */
  let befriended: Promise<void> | undefined;
  const suFriends = () =>
    (befriended ??= (async () => {
      const f = new FriendsPostgres(su);
      const code = newCode();
      await f.createCode(benno, {
        code,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
      await f.requestWithCode(clara, code);
      await f.answer(benno, (await f.openRequests(benno))[0]?.id as string, true);
    })());

  it("US-SOZ-09 a friend can request the offer (not own_offer), a stranger's offer stays unknown, the own one is refused", async () => {
    await suFriends();
    const bens = await suOffer(benno, "Bens Ableger");
    const fremds = await suOffer(fremd, "Fremder Ableger");
    const sw = new SwapsPostgres(su);
    const listed = (await sw.friendOffers(clara)).map((o) => o.offerId);
    expect(listed).toEqual([bens.id]);
    expect((await sw.request(clara, fremds.id, { specimenId: null, text: null })).outcome).toBe(
      "offer_unknown",
    );
    expect((await sw.request(benno, bens.id, { specimenId: null, text: null })).outcome).toBe(
      "own_offer",
    );
    expect(
      (await sw.request(clara, bens.id, { specimenId: null, text: "Gern gegen einen Ableger" }))
        .outcome,
    ).toBe("requested");
  });

  // The superuser owner reads every species, so only the explicit check of the review status keeps a private name out.
  it('US-SOZ-04 SN-1 SN-2 with a superuser as table owner the recipient still sees no species of a private proposal and the giver "unbekannte Art" as the counter-offer', async () => {
    await suFriends();
    const tag = randomUUID().slice(0, 6);
    const secret = { latin: `Suus privatus ${tag}`, german: `Su Geheimart ${tag}` };
    const bensSpecies = await createNamedSpecies(su, benno, secret);
    const clarasSpecies = await createNamedSpecies(su, clara, {
      latin: `Suus clarae ${tag}`,
      german: null,
    });
    const make = async (owner: string, speciesId: string, marker: string) => {
      const made = await new SpecimenPostgres(su).create(owner, {
        speciesId,
        name: `Name – ${marker}`,
        marker,
        locationId: null,
        caughtAt: "2026-10-03",
      });
      if (typeof made === "string") throw new Error(made);
      await new SharingPostgres(su).set(owner, made.id, true, false);
      return made.id;
    };
    const offered = await make(benno, bensSpecies, `bm${tag}`);
    const mine = await make(clara, clarasSpecies, `cm${tag}`);
    const o = (await new OffersPostgres(su).create(benno, {
      specimenId: offered,
      type: "cutting",
      mode: "swap",
      wish: null,
      note: null,
    })) as { id: string };
    const sw = new SwapsPostgres(su);
    const r = await sw.request(clara, o.id, { specimenId: mine, text: null });
    expect(r.outcome).toBe("requested");
    const [recipient, giver] = [await sw.list(clara), await sw.list(benno)].map((list) =>
      list.find((x) => x.swapId === r.swapId),
    );
    // The recipient (Clara) sees no species of Benno's proposal; Benno's own row keeps it.
    expect(recipient).toMatchObject({
      speciesLatin: null,
      speciesGerman: null,
      counterName: `Suus clarae ${tag}`,
    });
    expect(giver).toMatchObject({
      speciesLatin: secret.latin,
      speciesGerman: secret.german,
      counterName: UNKNOWN_SPECIES,
    });
    expect(JSON.stringify(recipient)).not.toContain(secret.latin);
    expect(JSON.stringify(giver)).not.toContain(`Suus clarae ${tag}`);
    for (const marker of [`bm${tag}`, `cm${tag}`])
      expect(JSON.stringify([recipient, giver])).not.toContain(marker);
  });
});
