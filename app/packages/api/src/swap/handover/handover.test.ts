import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, holdTaxonLock } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { expectExactKeys, type KeyShape } from "../../exact-keys-test-helpers";
import { MATCH_CARD, MATCH_ENTRY, MATCH_REASONS } from "../exchange/exchange-shapes.test-helpers";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-QG-05 QG-D2: the whitelisted fields of one side of a swap (US-SOZ-10, US-SOZ-11) and of a history entry (US-SOZ-13).
// The giver never gets the recipient's marker, and no account id of the other side.
const SWAP_SIDE: KeyShape = {
  swapId: true,
  role: true,
  otherName: true,
  offerId: true,
  // The offered specimen's own name: the giver's row only, the recipient's row has null (P-05, US-SOZ-11).
  specimenName: true,
  specimenArchived: true,
  speciesLatin: true,
  speciesGerman: true,
  type: true,
  mode: true,
  counterName: true,
  counterText: true,
  status: true,
  requestedAt: true,
  reason: true,
  cause: true,
  proposal: true,
  decidedAt: true,
  confirmedGiver: true,
  confirmedRecipient: true,
  givenSpecimenId: true,
  receivedSpecimenId: true,
  handedOverAt: true,
};
const SWAP_HISTORY_ENTRY: KeyShape = {
  swapId: true,
  date: true,
  friend: true,
  direction: true,
  species: true,
  speciesLatin: true,
  speciesGerman: true,
  type: true,
  mode: true,
  status: true,
  reason: true,
  cause: true,
  specimenId: true,
};

// US-SOZ-11 and US-SOZ-09: the handover of an accepted swap and the approved species in the exchange list, through the API
// (real PostgreSQL). The species is approved, so the recipient can see it; this is the one file of the swap module that
// holds the taxon lock (short: a handful of requests).
let pool: Pool;
let admin: Pool;
let releaseTaxa: (() => Promise<void>) | undefined;
// subF, subG and subH are fresh recipients of the plant, the offshoot and the recipient-first handovers: a recipient with
// several unmarked specimens of a species must give markers (`specimen.markers_missing`), which would change the other tests' states.
const [subA, subB, subC, subD, subE, subOp, subF, subG, subH] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(
  () => `soz11-${randomUUID()}`,
) as [string, string, string, string, string, string, string, string, string];
// Fresh recipients of the two refusals of the giver.
const subI = `soz11-${randomUUID()}`;
const subJ = `soz11-${randomUUID()}`;
/** Keepers the US-TAU-06 tests create on the fly; afterAll removes them with the fixed subjects. */
const fresh: string[] = [];
// The display name an account gets from its sign-in (the token's `name`); a friend's row stores it.
const nameOf = (sub: string) => `Name ${sub.slice(-4)}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: nameOf(sub), email_verified: true }
    : null;
};
// 2026-10-09 23:30 UTC: already 10 October in Berlin (NFR-08).
const NOW = new Date("2026-10-09T23:30:00Z");
// Friend codes are checked against the database clock, so befriending runs on the real time.
let clockNow = NOW;
let app: ReturnType<typeof createApp>;
type Res = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
  key: string | null = randomUUID(),
): Promise<Res> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  if (key && method !== "GET") headers["idempotency-key"] = key;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}

let speciesId = "";
const specimen = async (sub: string, marker?: string) =>
  (
    await call(sub, "POST", "/specimens", {
      timeZone: "Europe/Berlin",
      speciesId,
      ...(marker ? { marker } : {}),
    })
  ).body.id as string;
async function befriend(inviter: string, redeemer: string) {
  clockNow = new Date();
  const { code } = (await call(inviter, "POST", "/friends/invitations", {})).body;
  await call(redeemer, "POST", "/friends/requests", { code });
  const incoming = (await call(inviter, "GET", "/friends/requests")).body.incoming as {
    id: string;
  }[];
  await call(inviter, "POST", `/friends/requests/${incoming[0]?.id}/answer`, {
    decision: "accept",
  });
  clockNow = NOW;
}
/** An accepted swap: A offers a fresh specimen (marker `m`) of the given type, B requests, A accepts. */
async function accepted(
  m: string,
  mode: "swap" | "give_away" = "swap",
  by = subB,
  type: "cutting" | "plant" | "offshoot" = "cutting",
) {
  const id = await specimen(subA, m);
  await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
  const offerId = (await call(subA, "POST", "/offers", { specimenId: id, type, mode })).body
    .id as string;
  const swapId = (await call(by, "POST", `/offers/${offerId}/request`, {})).body.swapId as string;
  await call(subA, "POST", `/swaps/${swapId}/answer`, { action: "accept" });
  return { specimenId: id, offerId, swapId };
}
const confirm = (
  sub: string | null,
  swapId: string,
  body: Record<string, unknown> = {},
  key?: string | null,
) => call(sub, "POST", `/swaps/${swapId}/handover`, { timeZone: "Europe/Berlin", ...body }, key);
const swaps = async (sub: string) =>
  (await call(sub, "GET", "/swaps")).body as {
    received: { swapId: string; status: string }[];
    sent: { swapId: string; status: string }[];
  };

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin);
  await migrate(pool);
  app = createApp({ reviewer, pool, clock: () => clockNow });
  for (const sub of [subA, subB, subC, subD, subE, subOp, subF, subG, subH, subI, subJ])
    await call(sub, "GET", "/account");
  await admin.query(
    "insert into account_role (account, role) select id, 'operator' from account where subject = $1",
    [subOp],
  );
  speciesId = (
    await call(subA, "POST", "/species", {
      latinName: `Handoverus${randomUUID()
        .replace(/[0-9-]/g, "x")
        .slice(0, 8)} novus`,
      difficulty: 2,
      standardLevel: 2,
      lightDemandLux: 15000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
      source: "RHS",
    })
  ).body.id;
  const entries = (await call(subOp, "GET", "/review")).body.entries as {
    species: { id: string } | null;
    reviewCase: { id: string };
  }[];
  const entry = entries.find((e) => e.species?.id === speciesId);
  await call(subOp, "POST", `/review/${entry?.reviewCase.id}/decide`, { status: "reviewed" });
  await befriend(subA, subB);
  await befriend(subA, subC);
  await befriend(subA, subD);
  await befriend(subA, subE);
  await befriend(subA, subF);
  await befriend(subA, subG);
  await befriend(subA, subH);
  await befriend(subA, subI);
  await befriend(subA, subJ);
}, 120_000);
afterAll(async () => {
  const accounts = "select id from account where subject = any($1)";
  const subs = [[subA, subB, subC, subD, subE, subOp, subF, subG, subH, subI, subJ, ...fresh]];
  await admin.query(`delete from swap where account_id in (${accounts})`, subs);
  await admin.query(`delete from offer where account_id in (${accounts})`, subs);
  await admin.query(`delete from care_profile where account_id in (${accounts})`, subs);
  await admin.query(`delete from specimen where account_id in (${accounts})`, subs);
  await admin.query(
    `delete from species where id in (select object_id from review_case where account_id in (${accounts}))`,
    subs,
  );
  await admin.query(`delete from friendship where account_id in (${accounts})`, subs);
  await admin.query("delete from account where subject = any($1)", subs);
  await pool.end();
  await releaseTaxa?.();
  await admin.end();
});

describe("US-SOZ-11 the handover through the API", () => {
  it("without a token 401, no Idempotency-Key 400, bad time zone 400, unknown or foreign swap 404", async () => {
    const a = await accepted("H0");
    expect((await confirm(null, a.swapId)).status).toBe(401);
    expect((await confirm(subA, a.swapId, {}, null)).status).toBe(400);
    expect((await confirm(subA, a.swapId, { timeZone: "Mars/Base" })).body.error.details).toEqual([
      { field: "timeZone", code: "input.invalid" },
    ]);
    expect((await confirm(subA, randomUUID())).body.error.code).toBe("swap.not_found");
    expect((await confirm(subC, a.swapId)).body.error.code).toBe("swap.not_found");
  });

  it("only an accepted swap can be handed over (409 swap.wrong_state)", async () => {
    const id = await specimen(subA, "H1");
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" })
    ).body.id as string;
    const swapId = (await call(subB, "POST", `/offers/${offerId}/request`, {})).body
      .swapId as string;
    expect(await confirm(subA, swapId)).toMatchObject({
      status: 409,
      body: { error: { code: "swap.wrong_state" } },
    });
  });

  it("US-SOZ-11 the first confirmation waits; the second completes: a cutting leaves the giver's plant active, the recipient gets a new cutting with today's local date at the growth location of the recipient's own care profile, both sides see 'handed over'", async () => {
    const mineLoc = (
      await call(subB, "POST", "/locations", {
        name: "Fensterbank",
        kind: "indoor",
        lightZoneId: null,
      })
    ).body.id as string;
    expect(
      (await call(subB, "PUT", `/care-profiles/${speciesId}`, { growthLocationId: mineLoc }))
        .status,
    ).toBe(200);
    const a = await accepted("H2");
    expect(await confirm(subB, a.swapId)).toMatchObject({
      status: 200,
      body: { status: "waiting" },
    });
    expect(
      (await call(subA, "GET", "/specimens/archived")).body.archived.map(
        (x: { id: string }) => x.id,
      ),
    ).not.toContain(a.specimenId);
    const done = await confirm(subA, a.swapId);
    expect(done).toMatchObject({
      status: 200,
      body: { status: "handed_over", receivedSpecimenId: null },
    });
    // QG-D2 (US-QG-05): the giver completes and gets the whitelisted fields, without the new specimen's id.
    expectExactKeys(done.body, { status: true, receivedSpecimenId: true }, "giver completes");
    // A cutting leaves the mother plant in the collection (Q-149); only a plant is archived (see the plant test below).
    const archived = (await call(subA, "GET", "/specimens/archived")).body.archived as {
      id: string;
    }[];
    expect(archived.map((x) => x.id)).not.toContain(a.specimenId);
    const mine = (await call(subB, "GET", "/specimens")).body.specimens as {
      id: string;
      status: string;
      caughtAt: string;
      locationId: string | null;
    }[];
    // The new specimen is the one in the recipient's location for this species.
    expect(mine.find((x) => x.locationId === mineLoc)).toMatchObject({
      status: "cutting",
      caughtAt: "2026-10-10",
    });
    expect((await swaps(subA)).received.find((s) => s.swapId === a.swapId)?.status).toBe(
      "handed_over",
    );
    expect((await swaps(subB)).sent.find((s) => s.swapId === a.swapId)?.status).toBe("handed_over");
    const listed = (
      await call(subC, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.map((x: { offerId: string }) => x.offerId);
    expect(listed).not.toContain(a.offerId);
    expect((await confirm(subA, a.swapId)).body).toMatchObject({ status: "handed_over" });
  });

  it("US-SOZ-11 a plant given away is archived as 'Verschenkt an'; the recipient's new specimen is private (nothing shared)", async () => {
    const a = await accepted("H3", "give_away", subB, "plant");
    await confirm(subA, a.swapId);
    // B owns the species since the test before, so the naming rule asks for a marker.
    const done = await confirm(subB, a.swapId, { marker: "blau" });
    const archived = (await call(subA, "GET", "/specimens/archived")).body.archived as {
      id: string;
      archivedReason: string;
    }[];
    // US-BES-07: the reason names the recipient (B), whoever confirmed last; the giver's own name never appears in it.
    expect(archived.find((x) => x.id === a.specimenId)?.archivedReason).toBe(
      `Verschenkt an ${nameOf(subB)}`,
    );
    const shared = (await call(subB, "GET", "/sharing")).body.shared as { specimenId: string }[];
    expect(shared.map((s) => s.specimenId)).not.toContain(done.body.receivedSpecimenId);
  });

  it("US-SOZ-11 a plant handed over by swap is archived as 'Getauscht mit' and the recipient gets a plant", async () => {
    const a = await accepted("H6", "swap", subF, "plant");
    await confirm(subA, a.swapId);
    const done = await confirm(subF, a.swapId);
    expect(done.body).toMatchObject({ status: "handed_over" });
    const archived = (await call(subA, "GET", "/specimens/archived")).body.archived as {
      id: string;
      archivedReason: string;
    }[];
    // US-BES-07: the recipient (F) confirmed last and is still the one the reason names.
    expect(archived.find((x) => x.id === a.specimenId)?.archivedReason).toBe(
      `Getauscht mit ${nameOf(subF)}`,
    );
    const mine = (await call(subF, "GET", "/specimens")).body.specimens as {
      id: string;
      status: string;
    }[];
    expect(mine.find((x) => x.id === done.body.receivedSpecimenId)?.status).toBe("plant");
    // The giver's side names the plant while it is archived (the card's archive line, Q-85) ...
    const side = (await call(subA, "GET", "/swaps")).body.received.find(
      (s: { swapId: string }) => s.swapId === a.swapId,
    );
    expect(side).toMatchObject({ specimenName: expect.any(String), specimenArchived: true });
    // ... and names it without the archive line once it is restored (US-BES-07).
    expect((await call(subA, "POST", `/specimens/${a.specimenId}/restore`, {})).status).toBe(200);
    const restored = (await call(subA, "GET", "/swaps")).body.received.find(
      (s: { swapId: string }) => s.swapId === a.swapId,
    );
    expect(restored).toMatchObject({ specimenName: side.specimenName, specimenArchived: false });
  });

  it("US-BES-07 US-SOZ-11 the recipient confirms first and the giver last: the reason names the recipient by the name the giver's row stores, never the giver", async () => {
    const a = await accepted("H11", "give_away", subH, "plant");
    expect(await confirm(subH, a.swapId)).toMatchObject({
      status: 200,
      body: { status: "waiting" },
    });
    const done = await confirm(subA, a.swapId);
    expect(done.body).toMatchObject({ status: "handed_over", receivedSpecimenId: null });
    const archived = (await call(subA, "GET", "/specimens/archived")).body.archived as {
      id: string;
      archivedReason: string;
    }[];
    const reason = archived.find((x) => x.id === a.specimenId)?.archivedReason;
    expect(reason).toBe(`Verschenkt an ${nameOf(subH)}`);
    expect(reason).not.toContain(nameOf(subA));
  });

  it("US-SOZ-11 an offshoot handed over leaves the giver's plant active and the swap names the given specimen (history entry)", async () => {
    const a = await accepted("H7", "swap", subG, "offshoot");
    await confirm(subA, a.swapId);
    const done = await confirm(subG, a.swapId);
    expect(done.body).toMatchObject({ status: "handed_over" });
    const archived = (await call(subA, "GET", "/specimens/archived")).body.archived as {
      id: string;
    }[];
    expect(archived.map((x) => x.id)).not.toContain(a.specimenId);
    const mine = (await call(subA, "GET", "/specimens")).body.specimens as {
      id: string;
      status: string;
    }[];
    expect(mine.find((x) => x.id === a.specimenId)).toBeDefined();
    const sent = (await call(subA, "GET", "/swaps")).body.received as {
      swapId: string;
      status: string;
      givenSpecimenId: string | null;
    }[];
    expect(sent.find((s) => s.swapId === a.swapId)).toMatchObject({
      status: "handed_over",
      givenSpecimenId: a.specimenId,
    });
    const history = (await call(subA, "GET", "/swaps/history")).body.entries as {
      swapId: string;
      type: string;
      specimenId: string | null;
    }[];
    expect(history.find((e) => e.swapId === a.swapId)).toMatchObject({
      type: "offshoot",
      specimenId: a.specimenId,
    });
  });

  it("US-SOZ-11 the giver's side names the offered specimen of an accepted plant; the recipient's side does not (P-05)", async () => {
    const a = await accepted("H8", "swap", subF, "plant");
    const name = (
      (await call(subA, "GET", "/specimens")).body.specimens as { id: string; name: string }[]
    ).find((x) => x.id === a.specimenId)?.name;
    expect(name).toBeTruthy();
    const giverSide = (await call(subA, "GET", "/swaps")).body.received.find(
      (s: { swapId: string }) => s.swapId === a.swapId,
    );
    expect(giverSide).toMatchObject({ specimenName: name, specimenArchived: false });
    const recipientSide = (await call(subF, "GET", "/swaps")).body.sent.find(
      (s: { swapId: string }) => s.swapId === a.swapId,
    );
    expect(recipientSide).toMatchObject({ specimenName: null, specimenArchived: false });
  });

  it("US-SOZ-11 the names are read for an accepted or handed-over plant only: a cutting and a requested plant name nothing (P-08)", async () => {
    const cutting = await accepted("H9", "swap", subE, "cutting");
    const requestedId = await specimen(subA, "H10");
    await call(subA, "PUT", `/sharing/specimens/${requestedId}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: requestedId, type: "plant", mode: "swap" })
    ).body.id as string;
    const requestedSwap = (await call(subE, "POST", `/offers/${offerId}/request`, {})).body
      .swapId as string;
    const received = (await call(subA, "GET", "/swaps")).body.received as {
      swapId: string;
      specimenName: string | null;
    }[];
    expect(received.find((s) => s.swapId === cutting.swapId)?.specimenName).toBeNull();
    expect(received.find((s) => s.swapId === requestedSwap)?.specimenName).toBeNull();
  });

  it("a recipient who has the species already is asked for a marker and nothing is written until it is given", async () => {
    await specimen(subC);
    const a = await accepted("H4", "swap", subC);
    const refused = await confirm(subC, a.swapId);
    expect(refused).toMatchObject({
      status: 409,
      body: { error: { code: "specimen.marker_required" } },
    });
    expect((await swaps(subC)).sent.find((s) => s.swapId === a.swapId)?.status).toBe("accepted");
    await confirm(subA, a.swapId);
    const ok = await confirm(subC, a.swapId, { marker: "rot" });
    expect(ok.body.status).toBe("handed_over");
    const mine = (await call(subC, "GET", "/specimens")).body.specimens as {
      id: string;
      marker: string | null;
    }[];
    expect(mine.find((x) => x.id === ok.body.receivedSpecimenId)?.marker).toBe("rot");
  });

  it.each([
    ["specimen.marker_required", () => subI, "I1", [] as string[], {}, [undefined]],
    ["specimen.markers_missing", () => subJ, "J1", [undefined], { marker: "neu" }, ["blau"]],
  ])(
    "US-QG-05 QG-D2 the giver's refusal of a handover carries the code only; the recipient gets %s with its data",
    async (code, who, offered, before, body, later) => {
      const sub = who();
      for (const marker of before) await specimen(sub, marker);
      const a = await accepted(offered, "swap", sub);
      expect((await confirm(sub, a.swapId, body)).body.status).toBe("waiting");
      for (const marker of later) await specimen(sub, marker);
      const refused = await confirm(subA, a.swapId);
      expect(refused.status).toBe(409);
      expectExactKeys(refused.body, { error: { code: true, text: true } }, "giver handover");
      expect(refused.body.error.code).toBe("swap.recipient_marker_needed");
      const own = await confirm(sub, a.swapId, body);
      expect(own.body.error).toMatchObject({ code, data: expect.anything() });
    },
  );

  it("the same Idempotency-Key answers once", async () => {
    const a = await accepted("H5");
    const key = randomUUID();
    const first = await confirm(subB, a.swapId, {}, key);
    expect((await confirm(subB, a.swapId, {}, key)).body).toEqual(first.body);
  });
});

describe("US-SOZ-09 approved species, 'you lack it' and the wishlist hint in the exchange list", () => {
  const listed = async (sub: string) =>
    (await call(sub, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")).body.offers as {
      offerId: string;
      speciesLatin: string | null;
      lack: boolean | null;
      onWishlist: boolean;
    }[];
  const open = async (m: string) => {
    const id = await specimen(subA, m);
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    return (await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" }))
      .body.id as string;
  };

  it("a friend sees the approved species and 'you lack it'; the wishlist hint appears once the species is on my wishlist, without the list (FR-WUN-07)", async () => {
    const o = await open("L1");
    const seen = (await listed(subC)).find((x) => x.offerId === o);
    expect(seen?.onWishlist).toBe(false);
    // "You lack it" is a real yes or no for an approved species (the person may own it already); unknown only for an unknown species.
    expect(typeof seen?.lack).toBe("boolean");
    expect(seen?.speciesLatin).toBeTruthy();
    await call(subC, "POST", "/wishes", { name: seen?.speciesLatin });
    const r = await call(subC, "GET", "/exchange/offers?timeZone=Europe%2FBerlin");
    expect(r.body.offers.find((x: { offerId: string }) => x.offerId === o).onWishlist).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain('"wishes"');
  });
});

describe("US-TAU-01 the match deck through the API", () => {
  const deck = async (sub: string | null) =>
    call(sub, "GET", "/exchange/match?timeZone=Europe%2FBerlin");
  type Card = {
    offerId: string;
    speciesLatin: string;
    reasons: { kind: string; species: string; reasoning: string | null }[];
  };

  it("without a token 401; an invalid time zone 400", async () => {
    expect((await deck(null)).status).toBe(401);
    expect((await call(subE, "GET", "/exchange/match")).status).toBe(400);
  });

  it("a friend with the species on the wishlist sees the card with its reason; a friend without the wish, a stranger and the giver see none (P-04, P-05, FR-TAU-02)", async () => {
    const id = await specimen(subA, "T1");
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "plant", mode: "give_away" })
    ).body.id as string;
    const latin = (
      await call(subE, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.find((x: { offerId: string }) => x.offerId === offerId).speciesLatin as string;
    expect(((await deck(subE)).body.cards as Card[]).filter((c) => c.offerId === offerId)).toEqual(
      [],
    );
    await call(subE, "POST", "/wishes", { name: latin });
    const mine = ((await deck(subE)).body.cards as Card[]).filter((c) => c.offerId === offerId);
    expect(mine).toHaveLength(1);
    expect(mine[0]?.reasons).toEqual([{ kind: "wishlist", species: latin, reasoning: null }]);
    expect(JSON.stringify((await deck(subE)).body)).not.toContain('"wishes"');
    for (const other of [subD, subOp, subA])
      expect(((await deck(other)).body.cards as Card[]).map((c) => c.offerId)).not.toContain(
        offerId,
      );
  });

  it("US-TAU-07 an empty deck names the reason from the own numbers: no friends for a stranger, no wishes for a friend without a wish", async () => {
    expect((await deck(subOp)).body).toMatchObject({ cards: [], empty: "no_friends" });
    const noWish = (await deck(subD)).body as { cards: Card[]; empty: string | null };
    expect(noWish.cards).toEqual([]);
    expect(noWish.empty).toBe("no_wishes");
    // A friend with a card has no reason.
    expect(((await deck(subE)).body as { empty: string | null }).empty).toBeNull();
  });

  it("US-TAU-04 the card carries the reasoning of my wish exactly as written; a stranger never gets it", async () => {
    const id = await specimen(subA, "T1b");
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "plant", mode: "give_away" })
    ).body.id as string;
    const latin = (
      await call(subB, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.find((x: { offerId: string }) => x.offerId === offerId).speciesLatin as string;
    const reasoning = "Bleibt klein, für das Fensterbrett.";
    expect((await call(subB, "POST", "/wishes", { name: latin, reasoning })).status).toBe(201);
    const card = ((await deck(subB)).body.cards as Card[]).find((c) => c.offerId === offerId);
    expect(card?.reasons).toEqual([{ kind: "wishlist", species: latin, reasoning }]);
    for (const other of [subD, subE, subOp, subA])
      expect(JSON.stringify((await deck(other)).body)).not.toContain(reasoning);
  });
});

describe("DM-TAU-02 US-TAU-05 the wish flag and 'fits both ways' through the API", () => {
  const deck = async (sub: string | null) =>
    call(sub, "GET", "/exchange/match?timeZone=Europe%2FBerlin");
  type Card = {
    offerId: string;
    reasons: { kind: string; giverName?: string; offerId?: string }[];
  };
  const visible = (sub: string | null, wishId: string, value: unknown, key?: string | null) =>
    call(sub, "POST", `/wishes/${wishId}/visibility`, { visible: value }, key);
  const chip = async (sub: string, offerId: string) =>
    ((await deck(sub)).body.cards as Card[])
      .find((c) => c.offerId === offerId)
      ?.reasons.filter((r) => r.kind === "both_ways");

  it("the flag is private by default; the chip shows only for a marked wish, and only to confirmed friends, and goes when taken back", async () => {
    const id = await specimen(subA, "W1");
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "plant", mode: "give_away" })
    ).body.id as string;
    const latin = (
      await call(subB, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.find((x: { offerId: string }) => x.offerId === offerId).speciesLatin as string;
    // E wishes for the species and offers one of its own, so that the giver's wish can fit E's offer.
    await call(subE, "POST", "/wishes", { name: latin });
    const own = await specimen(subE, "W1b");
    await call(subE, "PUT", `/sharing/specimens/${own}`, { share: "friends" });
    const made = await call(subE, "POST", "/offers", {
      specimenId: own,
      type: "cutting",
      mode: "swap",
    });
    const eOffer = made.body.id as string;
    // The giver wishes for the species, not marked: nothing is said (P-05, FR-WUN-07).
    const wishId = (await call(subA, "POST", "/wishes", { name: latin })).body.wish.id as string;
    expect((await call(subA, "GET", "/wishes/visible-to-friends")).body).toEqual({ wishIds: [] });
    expect(await chip(subE, offerId)).toEqual([]);
    // Marked: the card of the giver's offer fits both ways and names E's own offer.
    const set = await visible(subA, wishId, true);
    expect(set.status).toBe(200);
    expect(set.body).toMatchObject({ visible: true, changed: true });
    expect((await call(subA, "GET", "/wishes/visible-to-friends")).body).toEqual({
      wishIds: [wishId],
    });
    expect(await chip(subE, offerId)).toEqual([
      expect.objectContaining({ kind: "both_ways", offerId: eOffer }),
    ]);
    // A stranger sees no card and nothing of the wish.
    expect(JSON.stringify((await deck(subOp)).body)).not.toContain(wishId);
    expect(JSON.stringify((await deck(subE)).body)).not.toContain('"visible"');
    // The marked wish does not move the card (FR-TAU-06) and taking it back removes the chip at the next view.
    expect((await visible(subA, wishId, false)).status).toBe(200);
    expect(await chip(subE, offerId)).toEqual([]);
  });

  it("without a token 401, without Idempotency-Key 400, a non-boolean 400; a foreign or unknown wish 404 and untouched (P-04)", async () => {
    const wishId = (await call(subC, "POST", "/wishes", { name: "Flagus testus" })).body.wish
      .id as string;
    expect((await visible(null, wishId, true)).status).toBe(401);
    expect((await visible(subC, wishId, true, null)).status).toBe(400);
    const bad = await visible(subC, wishId, "yes");
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("input.invalid");
    const foreign = await visible(subD, wishId, true);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe("wish.not_found");
    expect((await visible(subC, randomUUID(), true)).status).toBe(404);
    expect((await call(subC, "GET", "/wishes/visible-to-friends")).body).toEqual({ wishIds: [] });
    expect((await call(subD, "GET", "/wishes/visible-to-friends")).body).toEqual({ wishIds: [] });
  });

  it("a bought wish cannot be made visible: 409 wish.not_open_for_friends with a German text", async () => {
    const wishId = (await call(subC, "POST", "/wishes", { name: "Boughtus flagus" })).body.wish
      .id as string;
    await call(subC, "POST", `/wishes/${wishId}/buy`, {});
    const r = await visible(subC, wishId, true);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("wish.not_open_for_friends");
    expect(r.body.error.text).toContain("gekauft");
  });
});

describe("US-TAU-03 Yes on a match card through the API", () => {
  const yes = (sub: string | null, offerId: string) =>
    call(sub, "POST", `/exchange/match/${offerId}/yes`, {});
  const openOffer = async (m: string) => {
    const id = await specimen(subA, m);
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    return (await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" }))
      .body.id as string;
  };

  it("without a token 401; an unknown offer 404", async () => {
    expect((await yes(null, randomUUID())).status).toBe(401);
    expect(await yes(subE, randomUUID())).toMatchObject({
      status: 404,
      body: { error: { code: "offer.not_found" } },
    });
  });

  it("Yes creates one swap request with an open return; the requester sees it at once, the giver 8 s later; a second Yes creates nothing", async () => {
    const offerId = await openOffer("T7");
    clockNow = new Date();
    const first = await yes(subE, offerId);
    expect(first).toMatchObject({ status: 201, body: { outcome: "requested" } });
    const again = await yes(subE, offerId);
    expect(again).toMatchObject({
      status: 201,
      body: { outcome: "already_requested", swapId: null },
    });
    expect((await swaps(subE)).sent.filter((r) => r.swapId === first.body.swapId)).toHaveLength(1);
    // Inside the 8 s window the giver does not see the Yes yet (US-TAU-03, the undo window of US-TAU-02).
    expect((await swaps(subA)).received.filter((r) => r.swapId === first.body.swapId)).toHaveLength(
      0,
    );
    clockNow = new Date(clockNow.getTime() + 8_000);
    const received = (await swaps(subA)).received.filter((r) => r.swapId === first.body.swapId);
    expect(received).toHaveLength(1);
    expect(
      (await swaps(subA)).received.filter((r) => r.status === "requested").length,
    ).toBeGreaterThan(0);
    clockNow = NOW;
  });

  it("the giver, a stranger and a non-friend cannot answer Yes on this offer (P-04, P-05)", async () => {
    const offerId = await openOffer("T8");
    expect(await yes(subA, offerId)).toMatchObject({
      status: 409,
      body: { error: { code: "swap.own_offer" } },
    });
    for (const other of [subOp])
      expect(await yes(other, offerId)).toMatchObject({
        status: 404,
        body: { error: { code: "offer.not_found" } },
      });
  });

  it("an offer that was withdrawn meanwhile is refused with offer.not_found, the answer of an ended offer too, and creates nothing (P-10, P-05)", async () => {
    const offerId = await openOffer("T9");
    await call(subA, "POST", `/offers/${offerId}/withdraw`, {});
    expect(await yes(subE, offerId)).toMatchObject({
      status: 404,
      body: { error: { code: "offer.not_found" } },
    });
  });
});

describe("US-TAU-02 No and Later through the API", () => {
  const TZ = "Europe/Berlin";
  const answer = (sub: string | null, offerId: string, a: string) =>
    call(sub, "PUT", `/exchange/match/${offerId}/answer`, { answer: a, timeZone: TZ });
  const undo = (sub: string | null, offerId: string) =>
    call(sub, "DELETE", `/exchange/match/${offerId}/answer`);
  type Entry = { offerId: string; answer: string; state: string; answeredOn: string };
  type Raw = { cards: { offerId: string; requested: boolean }[]; entries: Entry[] };
  const raw = async (sub: string) =>
    (await call(sub, "GET", `/exchange/match?timeZone=Europe%2FBerlin`)).body as Raw;
  /** The open cards and the offers answered with Later, as the deck page shows them. */
  const deck = async (sub: string) => {
    const r = await raw(sub);
    return { cards: r.cards, later: r.entries.filter((e) => e.answer === "later") };
  };
  /** An open offer of subA whose species is on the wishlist of subE. */
  const matching = async (m: string) => {
    const id = await specimen(subA, m);
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" })
    ).body.id as string;
    const latin = (
      await call(subE, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.find((x: { offerId: string }) => x.offerId === offerId).speciesLatin as string;
    await call(subE, "POST", "/wishes", { name: latin });
    return offerId;
  };

  it("without a token 401, a bad answer or time zone 400, an unknown offer 404 and nothing is stored", async () => {
    const offerId = await matching("T20");
    expect((await answer(null, offerId, "no")).status).toBe(401);
    expect((await answer(subE, offerId, "yes")).status).toBe(400);
    expect(
      (await call(subE, "PUT", `/exchange/match/${offerId}/answer`, { answer: "no" })).status,
    ).toBe(400);
    expect((await answer(subE, randomUUID(), "no")).status).toBe(404);
    expect((await deck(subE)).cards.map((c) => c.offerId)).toContain(offerId);
  });

  it("Later keeps the card in `later`, No removes it from the deck, undo brings it back; the answer survives a reload", async () => {
    const offerId = await matching("T21");
    expect(await answer(subE, offerId, "later")).toMatchObject({ status: 200 });
    let d = await deck(subE);
    expect(d.cards.map((c) => c.offerId)).not.toContain(offerId);
    expect(d.later.map((c) => c.offerId)).toContain(offerId);
    expect((await answer(subE, offerId, "no")).status).toBe(200);
    d = await deck(subE);
    expect(d.cards.map((c) => c.offerId)).not.toContain(offerId);
    expect(d.later.map((c) => c.offerId)).not.toContain(offerId);
    // US-TAU-06: the declined offer is still findable, with its date and state.
    expect((await raw(subE)).entries.find((e) => e.offerId === offerId)).toMatchObject({
      answer: "no",
      state: "open",
      answeredOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect((await undo(subE, offerId)).status).toBe(200);
    expect((await deck(subE)).cards.map((c) => c.offerId)).toContain(offerId);
    expect(await undo(subE, offerId)).toMatchObject({
      status: 404,
      body: { error: { code: "offer.not_found" } },
    });
  });

  it("FR-TAU-02 P-04 P-05 answers are private: the giver and others see no change, and cannot answer or take back for me", async () => {
    const offerId = await matching("T22");
    const before = (await swaps(subA)).received.length;
    await answer(subE, offerId, "later");
    expect((await answer(subA, offerId, "no")).status).toBe(404);
    expect((await answer(subOp, offerId, "no")).status).toBe(404);
    expect((await undo(subOp, offerId)).status).toBe(404);
    expect((await deck(subE)).later.map((c) => c.offerId)).toContain(offerId);
    // No request and no change reaches the giver (FR-TAU-02).
    expect((await swaps(subA)).received).toHaveLength(before);
  });

  it("US-TAU-06 an offer that was withdrawn stays listed as unavailable and is removed only by the keeper (P-10)", async () => {
    const offerId = await matching("T24");
    await answer(subE, offerId, "later");
    await call(subA, "POST", `/offers/${offerId}/withdraw`, {});
    const e = (await raw(subE)).entries.find((x) => x.offerId === offerId);
    expect(e).toMatchObject({ state: "unavailable", answer: "later" });
    expect((await raw(subE)).cards.map((c) => c.offerId)).not.toContain(offerId);
    expect((await undo(subE, offerId)).status).toBe(200);
    expect((await raw(subE)).entries.map((x) => x.offerId)).not.toContain(offerId);
  });

  /** A fresh keeper who is a friend of subA; a fresh subject, so ending a friendship touches no other test. */
  const newKeeper = async () => {
    const keeper = `soz11-${randomUUID()}`;
    fresh.push(keeper);
    await call(keeper, "GET", "/account");
    await befriend(subA, keeper);
    return keeper;
  };
  /** A fresh keeper with an open offer of subA on the wishlist: the offer is on its deck, with the wish it came by. */
  const keeperWithOffer = async () => {
    const keeper = await newKeeper();
    const id = await specimen(subA, randomUUID());
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" })
    ).body.id as string;
    const latin = (
      await call(keeper, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.find((x: { offerId: string }) => x.offerId === offerId).speciesLatin as string;
    const wishId = (await call(keeper, "POST", "/wishes", { name: latin })).body.wish.id as string;
    return { keeper, offerId, latin, wishId };
  };
  /** The offer ends in one of the three ways of US-TAU-06: withdrawn, handed over to someone else, or the friendship ended. */
  const endOffer = async (
    how: "withdrawn" | "handed_over" | "friendship_ended",
    keeper: string,
    offerId: string,
  ) => {
    if (how === "withdrawn") {
      expect((await call(subA, "POST", `/offers/${offerId}/withdraw`, {})).status).toBe(200);
      return;
    }
    if (how === "handed_over") {
      // A fresh friend of the giver takes the offer, not the keeper; it owns no plant of the species, so no marker is asked.
      const recipient = await newKeeper();
      const swapId = (await call(recipient, "POST", `/offers/${offerId}/request`, {})).body
        .swapId as string;
      await call(subA, "POST", `/swaps/${swapId}/answer`, { action: "accept" });
      expect(await confirm(recipient, swapId)).toMatchObject({
        status: 200,
        body: { status: "waiting" },
      });
      expect((await confirm(subA, swapId)).body).toMatchObject({ status: "handed_over" });
      return;
    }
    const row = await admin.query(
      "select f.id from friendship f join account a on a.id = f.account_id where a.subject = $1 and f.other_id = (select id from account where subject = $2)",
      [subA, keeper],
    );
    expect((await call(subA, "POST", `/friends/${row.rows[0].id}/end`, {})).status).toBe(200);
  };
  /** What the keeper gets for an ended offer: its entry without the id, whether a card shows it, and the refusals of Yes and of an answer. */
  const endedView = async (keeper: string, offerId: string) => {
    const r = await raw(keeper);
    const entry = r.entries.find((x) => x.offerId === offerId);
    return {
      entry: { ...entry, offerId: "same" },
      onCards: r.cards.some((c) => c.offerId === offerId),
      yes: await call(keeper, "POST", `/exchange/match/${offerId}/yes`, {}),
      answer: await answer(keeper, offerId, "no"),
    };
  };

  it("US-TAU-06 an offer handed over to someone else stays listed as unavailable, and only the keeper removes it (P-10)", async () => {
    const { keeper, offerId } = await keeperWithOffer();
    expect((await answer(keeper, offerId, "later")).status).toBe(200);
    await endOffer("handed_over", keeper, offerId);
    expect((await raw(keeper)).entries.find((x) => x.offerId === offerId)).toMatchObject({
      state: "unavailable",
      answer: "later",
    });
    expect((await raw(keeper)).cards.map((c) => c.offerId)).not.toContain(offerId);
    expect((await undo(keeper, offerId)).status).toBe(200);
    expect((await raw(keeper)).entries.map((x) => x.offerId)).not.toContain(offerId);
  });

  it("US-TAU-06 an offer whose friendship ended stays listed as unavailable, and only the keeper removes it (P-10)", async () => {
    const { keeper, offerId } = await keeperWithOffer();
    expect((await answer(keeper, offerId, "later")).status).toBe(200);
    await endOffer("friendship_ended", keeper, offerId);
    expect((await raw(keeper)).entries.find((x) => x.offerId === offerId)).toMatchObject({
      state: "unavailable",
      answer: "later",
    });
    expect((await raw(keeper)).cards.map((c) => c.offerId)).not.toContain(offerId);
    expect((await undo(keeper, offerId)).status).toBe(200);
    expect((await raw(keeper)).entries.map((x) => x.offerId)).not.toContain(offerId);
  });

  it("US-TAU-06 P-05 P-10 withdrawn, handed over and ended look the same to the keeper: one entry, one refused Yes, one refused answer", async () => {
    const seen: Record<"withdrawn" | "handed_over" | "friendship_ended", unknown> = {
      withdrawn: null,
      handed_over: null,
      friendship_ended: null,
    };
    for (const how of ["withdrawn", "handed_over", "friendship_ended"] as const) {
      const { keeper, offerId } = await keeperWithOffer();
      expect((await answer(keeper, offerId, "later")).status).toBe(200);
      await endOffer(how, keeper, offerId);
      seen[how] = await endedView(keeper, offerId);
    }
    expect(seen.withdrawn).toMatchObject({
      entry: { state: "unavailable", answer: "later", card: null },
      onCards: false,
      yes: { status: 404, body: { error: { code: "offer.not_found" } } },
      answer: { status: 404, body: { error: { code: "offer.not_found" } } },
    });
    expect(seen.handed_over).toEqual(seen.withdrawn);
    expect(seen.friendship_ended).toEqual(seen.withdrawn);
  });

  it("US-TAU-01 an offer leaves the deck when the keeper buys or discards the wish for it; another keeper with the same wish still sees it (P-05)", async () => {
    const { keeper, offerId, latin, wishId } = await keeperWithOffer();
    const other = await newKeeper();
    const otherWish = (await call(other, "POST", "/wishes", { name: latin })).body.wish
      .id as string;
    const sees = async (sub: string) =>
      (await raw(sub)).cards.map((c) => c.offerId).includes(offerId);
    expect(await sees(keeper)).toBe(true);
    expect(await sees(other)).toBe(true);
    expect((await call(keeper, "POST", `/wishes/${wishId}/buy`, {})).status).toBe(200);
    expect(await sees(keeper)).toBe(false);
    expect(await sees(other)).toBe(true);
    expect((await call(other, "POST", `/wishes/${otherWish}/discard`, {})).status).toBe(200);
    expect(await sees(other)).toBe(false);
  });

  it("US-TAU-05 a card fits both ways when the giver asked for an own offer of mine; a Yes proposes it as the counter-offer; other friends see nothing", async () => {
    const theirs = await matching("T25");
    // My own open offer, shared with friends, which the giver (subA) asks for.
    const mineSpecimen = await specimen(subE, "T25mine");
    await call(subE, "PUT", `/sharing/specimens/${mineSpecimen}`, { share: "friends" });
    const mine = (
      await call(subE, "POST", "/offers", {
        specimenId: mineSpecimen,
        type: "cutting",
        mode: "swap",
      })
    ).body.id as string;
    expect((await call(subA, "POST", `/offers/${mine}/request`, {})).status).toBe(201);
    const cards = (await raw(subE)).cards as unknown as {
      offerId: string;
      reasons: { kind: string; offerId?: string; specimenId?: string }[];
    }[];
    const card = cards.find((c) => c.offerId === theirs);
    expect(card?.reasons.filter((r) => r.kind === "both_ways")).toMatchObject([
      { offerId: mine, specimenId: mineSpecimen },
    ]);
    // Nobody else learns that the giver wants something: no chip for another friend, none in the giver's own deck.
    for (const other of [subB, subC, subD])
      expect(
        JSON.stringify((await call(other, "GET", "/exchange/match?timeZone=Europe%2FBerlin")).body),
      ).not.toContain(mine);
    const yes = await call(subE, "POST", `/exchange/match/${theirs}/yes`, {
      counterSpecimenId: mineSpecimen,
    });
    expect(yes).toMatchObject({ status: 201, body: { outcome: "requested" } });
    const sent = (await swaps(subE)).sent.find((r) => r.swapId === yes.body.swapId);
    expect(sent).toBeTruthy();
    // A specimen that is not mine cannot be proposed.
    const other = await matching("T26");
    expect(
      await call(subE, "POST", `/exchange/match/${other}/yes`, { counterSpecimenId: randomUUID() }),
    ).toMatchObject({ status: 404, body: { error: { code: "specimen.not_found" } } });
  });

  it("a Yes after Later requests the offer and clears the Later entry (the request is the record)", async () => {
    const offerId = await matching("T23");
    await answer(subE, offerId, "later");
    expect(await call(subE, "POST", `/exchange/match/${offerId}/yes`, {})).toMatchObject({
      status: 201,
      body: { outcome: "requested" },
    });
    // US-TAU-03: the request is the record. The offer is no card any more and the stored Later is gone.
    const d = await deck(subE);
    expect(d.later.map((c) => c.offerId)).not.toContain(offerId);
    expect(d.cards.map((c) => c.offerId)).not.toContain(offerId);
  });
});

describe("US-SOZ-13 swap history and provenance through the API", () => {
  const history = async (sub: string | null) => call(sub, "GET", "/swaps/history");
  type Entry = {
    swapId: string;
    friend: string | null;
    direction: string;
    status: string;
    species: string | null;
  };

  it("without a token 401; a stranger has no history (P-04)", async () => {
    expect((await history(null)).status).toBe(401);
    expect((await history(subOp)).body.entries).toEqual([]);
  });

  it("both sides see the handed-over swap with the right direction, the friend's name and the species; open swaps are not history", async () => {
    const done = await accepted("T2", "swap", subD);
    await confirm(subA, done.swapId);
    await confirm(subD, done.swapId, { marker: "t2" });
    const open = await accepted("T3", "swap", subD);
    const mine = (await history(subA)).body.entries as Entry[];
    expect(mine.find((e) => e.swapId === done.swapId)).toMatchObject({
      direction: "given",
      status: "handed_over",
      friend: expect.any(String),
    });
    expect(mine.map((e) => e.swapId)).not.toContain(open.swapId);
    const theirs = (await history(subD)).body.entries as Entry[];
    expect(theirs.find((e) => e.swapId === done.swapId)).toMatchObject({
      direction: "received",
      status: "handed_over",
    });
  });

  it("declined, withdrawn and canceled swaps are part of the history with their reason", async () => {
    const id = await specimen(subA, "T4");
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" })
    ).body.id as string;
    const swapId = (await call(subB, "POST", `/offers/${offerId}/request`, {})).body
      .swapId as string;
    await call(subA, "POST", `/swaps/${swapId}/answer`, { action: "decline", reason: "Zu klein" });
    const e = ((await history(subB)).body.entries as (Entry & { reason: string | null })[]).find(
      (x) => x.swapId === swapId,
    );
    expect(e).toMatchObject({ status: "declined", reason: "Zu klein", direction: "received" });
  });

  it("the card of the received specimen shows from whom and when; the giver's and other cards show none", async () => {
    const a = await accepted("T5", "swap", subD);
    await confirm(subA, a.swapId);
    const done = await confirm(subD, a.swapId, { marker: "t5" });
    const cards = (await call(subD, "GET", "/specimens/cards?timeZone=Europe%2FBerlin")).body
      .cards as {
      id: string;
      provenance: { from: string | null; date: string } | null;
    }[];
    const card = cards.find((c) => c.id === done.body.receivedSpecimenId);
    expect(card?.provenance?.from).toBeTruthy();
    // The handover was just now; a fixed month here failed once the calendar moved on (issue 1092 CI, 2026-11-01).
    expect(Math.abs(Date.parse(card?.provenance?.date ?? "") - Date.now())).toBeLessThan(
      5 * 60_000,
    );
    const giverCards = (await call(subA, "GET", "/specimens/cards?timeZone=Europe%2FBerlin")).body
      .cards as { provenance: unknown }[];
    expect(giverCards.every((c) => c.provenance === null)).toBe(true);
  });

  it("the history and the provenance stay after the friendship ended, with the stored name", async () => {
    const a = await accepted("T6", "swap", subE);
    await confirm(subA, a.swapId);
    await confirm(subE, a.swapId, { marker: "t6" });
    const before = ((await history(subE)).body.entries as Entry[]).find(
      (e) => e.swapId === a.swapId,
    )?.friend;
    const friends = (await call(subA, "GET", "/friends")).body.friends as {
      id: string;
      displayName: string | null;
    }[];
    const link = await admin.query(
      "select f.id from friendship f join account a on a.id = f.account_id where a.subject = $1 and f.other_id = (select id from account where subject = $2)",
      [subA, subE],
    );
    expect(friends.map((f) => f.id)).toContain(link.rows[0].id);
    expect((await call(subA, "POST", `/friends/${link.rows[0].id}/end`, {})).status).toBe(200);
    const after = ((await history(subE)).body.entries as Entry[]).find(
      (e) => e.swapId === a.swapId,
    );
    expect(after).toMatchObject({ status: "handed_over", friend: before });
    const cards = (await call(subE, "GET", "/specimens/cards?timeZone=Europe%2FBerlin")).body
      .cards as { provenance: { from: string | null } | null }[];
    expect(cards.some((c) => c.provenance?.from === before)).toBe(true);
  });
});

describe("US-SOZ-05 feed events Swapped and Potted through the API", () => {
  type Ev = {
    type: string;
    friendName: string | null;
    speciesLatin: string | null;
    date: string | null;
    count: number;
  };
  const feed = async (sub: string) =>
    (await call(sub, "GET", "/feed?timeZone=Europe%2FBerlin&days=365")).body.events as Ev[];

  it("a swap I took part in shows as 'Getauscht' with the friend and the species on the handover day, for both sides", async () => {
    const a = await accepted("F1", "swap", subD);
    await confirm(subA, a.swapId);
    await confirm(subD, a.swapId, { marker: "f1" });
    // The database stamps the handover with its own clock; pin it to the test day so the test does not age.
    await admin.query("update swap set handed_over_at = $2 where swap_id = $1", [a.swapId, NOW]);
    for (const sub of [subA, subD]) {
      const e = (await feed(sub)).filter((x) => x.type === "swapped");
      expect(e.length).toBeGreaterThan(0);
      expect(e[0]).toMatchObject({ date: "2026-10-10", count: expect.any(Number) });
      expect(e[0]?.friendName).toBeTruthy();
    }
  });

  it("a stranger sees no swap event of two others (only if I am involved)", async () => {
    expect((await feed(subOp)).filter((x) => x.type === "swapped")).toEqual([]);
  });

  it("repotting a shared cutting creates 'Eingetopft' with the keeper's local day; the friend sees it, a private one stays private", async () => {
    const id = await specimen(subA, "F2");
    await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    const cutting = (
      await call(subA, "POST", "/specimens", {
        timeZone: "Europe/Berlin",
        speciesId,
        marker: "F3",
        status: "cutting",
      })
    ).body.id as string;
    await call(subA, "PUT", `/sharing/specimens/${cutting}`, { share: "friends" });
    const repotted = await call(subA, "POST", `/specimens/${cutting}/repot`, {
      timeZone: "Europe/Berlin",
    });
    expect(repotted.status).toBe(200);
    const potted = (await feed(subB)).filter((x) => x.type === "potted");
    expect(potted.map((x) => x.date)).toContain("2026-10-10");
  });
});

// US-QG-05 QG-D2: the swap and match outputs carry the whitelisted fields only. These scenarios add wishes, offers and
// swaps of the shared accounts, so they run last in this file and leave the scenarios above unchanged.
describe("US-QG-05 QG-D2 the swap and match outputs carry only the whitelisted fields", () => {
  const deck = async (sub: string | null) =>
    call(sub, "GET", "/exchange/match?timeZone=Europe%2FBerlin");
  // A shared offer of `sub` for a specimen of the approved species (every specimen of this file has it).
  const offer = async (
    sub: string,
    marker: string,
    type: "cutting" | "plant",
    mode: "swap" | "give_away",
  ) => {
    const id = await specimen(sub, marker);
    expect((await call(sub, "PUT", `/sharing/specimens/${id}`, { share: "friends" })).status).toBe(
      200,
    );
    const created = await call(sub, "POST", "/offers", { specimenId: id, type, mode });
    expect(created.status).toBe(201);
    return created.body.id as string;
  };

  it("US-QG-05 QG-D2 the swap sides and the history carry the swap fields only, with rows on both lists: no account id and no recipient marker", async () => {
    await specimen(subD); // the recipient already has the species, so the marker is asked at the handover
    const a = await accepted("QG5", "swap", subD); // subA gives, subD receives and completes the handover
    await confirm(subA, a.swapId);
    const done = await confirm(subD, a.swapId, { marker: "Rot5" });
    expect(done.body).toMatchObject({ status: "handed_over" });
    expectExactKeys(
      done.body,
      { status: true, receivedSpecimenId: true },
      "POST /swaps/:id/handover",
    );
    // subD offers a cutting and subA asks for it: subA is the recipient here, so `sent` has a row for subA as well.
    const offerD = await offer(subD, "QG5d", "cutting", "swap");
    const b = (await call(subA, "POST", `/offers/${offerD}/request`, {})).body.swapId as string;
    expect(b).toEqual(expect.any(String));
    expect((await call(subD, "POST", `/swaps/${b}/answer`, { action: "accept" })).status).toBe(200);

    const sides = (await call(subA, "GET", "/swaps")).body;
    expect(sides.received.map((x: { swapId: string }) => x.swapId)).toContain(a.swapId);
    expect(sides.sent.map((x: { swapId: string }) => x.swapId)).toContain(b);
    expectExactKeys(sides, { received: [SWAP_SIDE], sent: [SWAP_SIDE] }, "GET /swaps");
    const history = (await call(subA, "GET", "/swaps/history")).body;
    expect(history.entries.map((e: { swapId: string }) => e.swapId)).toContain(a.swapId);
    expectExactKeys(history, { entries: [SWAP_HISTORY_ENTRY] }, "GET /swaps/history");
  });

  it("US-QG-05 QG-D2 the match deck carries the card fields, both kinds of reason and an answered offer's card while open, and no account id", async () => {
    // subD wishes for the species of subA's offer and subA asks for one of subD's offers: the card "fits both ways" (US-TAU-05).
    const offerA = await offer(subA, "T5a", "plant", "give_away");
    const offerA2 = await offer(subA, "T5b", "cutting", "swap");
    const latin = (
      await call(subB, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")
    ).body.offers.find((x: { offerId: string }) => x.offerId === offerA).speciesLatin as string;
    expect(latin).toBeTruthy();
    expect((await call(subD, "POST", "/wishes", { name: latin })).status).toBe(201);
    const offerD = await offer(subD, "T5e", "cutting", "swap");
    expect((await call(subA, "POST", `/offers/${offerD}/request`, {})).status).toBe(201);

    const first = (await deck(subD)).body as {
      cards: { offerId: string; reasons: { kind: string }[] }[];
    };
    expect(first.cards.find((c) => c.offerId === offerA)?.reasons.map((r) => r.kind)).toEqual([
      "wishlist",
      "both_ways",
    ]);
    // "No" moves offerA to the entries, with its card while it is open; offerA2 stays a card (US-TAU-06, P-10).
    expect(
      (
        await call(subD, "PUT", `/exchange/match/${offerA}/answer`, {
          answer: "no",
          timeZone: "Europe/Berlin",
        })
      ).status,
    ).toBe(200);
    const body = (await deck(subD)).body;
    const entry = body.entries.find((e: { offerId: string }) => e.offerId === offerA);
    expect(entry).toBeDefined();
    // A non-null nested card: the shape below checks its keys, so it must be the real card and not a missing one.
    expect(entry.card).toEqual(expect.objectContaining({ offerId: offerA }));
    expect(body.cards.map((c: { offerId: string }) => c.offerId)).toContain(offerA2);
    expectExactKeys(
      body,
      { cards: [MATCH_CARD], entries: [MATCH_ENTRY], empty: true, requested: true },
      "GET /exchange/match",
    );
    for (const c of body.cards)
      for (const r of c.reasons)
        expectExactKeys(r, MATCH_REASONS[r.kind as keyof typeof MATCH_REASONS], "cards[].reasons");
    for (const e of body.entries)
      for (const r of e.card?.reasons ?? [])
        expectExactKeys(
          r,
          MATCH_REASONS[r.kind as keyof typeof MATCH_REASONS],
          "entries[].card.reasons",
        );
  });

  it("US-QS-32 US-QG-05 QG-D2 the match card carries the catalog picture of its species and its Wikipedia page, and no photo of the friend", async () => {
    const PICTURE = "https://upload.wikimedia.org/qs32/handover.jpg";
    const PAGE = "https://de.wikipedia.org/wiki/Handover_qs32";
    const id = await specimen(subA, "QS32");
    expect((await call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends" })).status).toBe(
      200,
    );
    const offerId = (
      await call(subA, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" })
    ).body.id as string;
    const probe = (await call(subD, "GET", "/exchange/offers?timeZone=Europe%2FBerlin")).body
      .offers as { offerId: string; speciesLatin: string | null }[];
    const latin = probe.find((x) => x.offerId === offerId)?.speciesLatin ?? null;
    expect(latin).toBeTruthy();
    // Self-contained: the keeper wishes for the species (a 409 when the wish of an earlier test already exists).
    expect([201, 409]).toContain((await call(subD, "POST", "/wishes", { name: latin })).status);
    // The catalog row of the species: its Latin name is unique to this file's run, the lock of this file is held, and the row
    // is deleted again in finally, so no taxon row leaks.
    await admin.query(
      `insert into taxon (latin_name, status, accepted_name, genus, family, catalog_fingerprint, built_at, image_url, page_url)
       values ($1, 'resolved', $1, 'Handoverus', 'Testaceae', 'qs32', now(), $2, $3)`,
      [latin, PICTURE, PAGE],
    );
    try {
      const body = (await deck(subD)).body as { cards: Record<string, unknown>[] };
      const card = body.cards.find((c) => c.offerId === offerId) as
        (Record<string, unknown> & { reasons: { kind: string }[] }) | undefined;
      expect(card).toBeDefined();
      expectExactKeys(card, MATCH_CARD, "GET /exchange/match cards[]");
      expect(card?.imageUrl).toBe(PICTURE);
      expect(card?.imageSourceUrl).toBe(PAGE);
      // The picture of the build has no license: no credit is made up (P-08).
      expect(card?.imageCredit).toBeNull();
      expect(typeof card?.photosShared).toBe("boolean");
      for (const r of card?.reasons ?? [])
        expectExactKeys(r, MATCH_REASONS[r.kind as keyof typeof MATCH_REASONS], "cards[].reasons");
      // US-POK-03: a stored picture wins, and its credit (file page, license, author) is on the card with exactly these keys.
      const COMMONS = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Handover_qs32.jpg";
      await admin.query(
        `insert into taxon_image (latin_name, image_url, file_page_url, license, author, retrieved_at)
         values ($1, $2, 'https://commons.wikimedia.org/wiki/File:Handover_qs32.jpg', 'CC-BY-4.0', 'Anna Beispiel', now())`,
        [latin, COMMONS],
      );
      const credited = ((await deck(subD)).body as { cards: Record<string, unknown>[] }).cards.find(
        (c) => c.offerId === offerId,
      );
      expectExactKeys(credited, MATCH_CARD, "GET /exchange/match cards[] (credited)");
      expect(credited?.imageUrl).toBe(COMMONS);
      expect(credited?.imageSourceUrl).toBe(PAGE);
      expect(credited?.imageCredit).toEqual({
        fileUrl: "https://commons.wikimedia.org/wiki/File:Handover_qs32.jpg",
        license: "CC-BY-4.0",
        author: "Anna Beispiel",
      });
    } finally {
      await admin.query("delete from taxon_image where latin_name = $1", [latin]);
      await admin.query("delete from taxon where latin_name = $1", [latin]);
    }
  });
});

// US-TAU-03 and US-TAU-07 through the API (real PostgreSQL), self-contained: its own giver and keepers with their friendships,
// wishes and offers, all removed in afterAll. The scenarios above end friendships of subA, so nothing here relies on them.
describe("US-TAU-03 an open request takes the offer out of the deck (real PostgreSQL)", () => {
  const [giverM, keepB, keepC, keepD, keepE, keepF, keepG, keepH] = [0, 1, 2, 3, 4, 5, 6, 7].map(
    () => `soz11-m-${randomUUID()}`,
  ) as [string, string, string, string, string, string, string, string];
  const keepers = [keepB, keepC, keepD, keepE, keepF, keepG, keepH];
  const mine = [giverM, ...keepers];
  const TZ = "timeZone=Europe%2FBerlin";
  const deck = async (sub: string) =>
    (await call(sub, "GET", `/exchange/match?${TZ}`)).body as {
      cards: { offerId: string }[];
      entries: { offerId: string }[];
      empty: string | null;
    };
  const cardIds = async (sub: string) => (await deck(sub)).cards.map((c) => c.offerId);
  /** An open shared offer of giverM for the approved species of this file. */
  const offerOf = async (marker: string) => {
    const id = await specimen(giverM, marker);
    await call(giverM, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
    return (
      await call(giverM, "POST", "/offers", { specimenId: id, type: "cutting", mode: "swap" })
    ).body.id as string;
  };
  const yes = (sub: string, offerId: string) =>
    call(sub, "POST", `/exchange/match/${offerId}/yes`, {});
  /** Acts on every card of the keeper until none is left, so that the empty reason is the one the test sets up. */
  const drain = async (sub: string, act: (offerId: string) => Promise<unknown>) => {
    for (let round = 0; round < 20; round += 1) {
      const ids = await cardIds(sub);
      if (ids.length === 0) return;
      for (const offerId of ids) await act(offerId);
    }
  };

  beforeAll(async () => {
    for (const sub of mine) await call(sub, "GET", "/account");
    for (const keeper of keepers) await befriend(giverM, keeper);
    // A probe offer gives the Latin name of the approved species; every keeper wishes for it.
    const probe = await offerOf("M0");
    const latin = (await call(keepB, "GET", `/exchange/offers?${TZ}`)).body.offers.find(
      (x: { offerId: string }) => x.offerId === probe,
    ).speciesLatin as string;
    for (const keeper of keepers) await call(keeper, "POST", "/wishes", { name: latin });
  }, 120_000);
  afterAll(async () => {
    const accounts = "select id from account where subject = any($1)";
    const subs = [mine];
    await admin.query(`delete from swap where account_id in (${accounts})`, subs);
    await admin.query(`delete from offer where account_id in (${accounts})`, subs);
    await admin.query(`delete from care_profile where account_id in (${accounts})`, subs);
    await admin.query(`delete from specimen where account_id in (${accounts})`, subs);
    await admin.query(`delete from friendship where account_id in (${accounts})`, subs);
    await admin.query("delete from account where subject = any($1)", subs);
  });

  it("after Yes the offer is gone from my deck on the next load, is listed under my requests and marked requested in the exchange", async () => {
    const offerId = await offerOf("M1");
    expect(await cardIds(keepB)).toContain(offerId);
    const r = await yes(keepB, offerId);
    expect(r).toMatchObject({ status: 201, body: { outcome: "requested" } });
    expect(await cardIds(keepB)).not.toContain(offerId);
    expect((await deck(keepB)).entries.map((e) => e.offerId)).not.toContain(offerId);
    expect((await swaps(keepB)).sent.map((s) => s.swapId)).toContain(r.body.swapId);
    const listed = (await call(keepB, "GET", `/exchange/offers?${TZ}`)).body.offers.find(
      (x: { offerId: string }) => x.offerId === offerId,
    );
    expect(listed?.requested).toBe(true);
  });

  it("P-04 another keeper's request does not hide the offer from me", async () => {
    const offerId = await offerOf("M2");
    expect((await yes(keepC, offerId)).status).toBe(201);
    expect(await cardIds(keepD)).toContain(offerId);
    expect(await cardIds(keepC)).not.toContain(offerId);
  });

  it("a withdrawn request brings the offer back into my deck", async () => {
    const offerId = await offerOf("M3");
    const r = await yes(keepE, offerId);
    expect(await cardIds(keepE)).not.toContain(offerId);
    expect(
      (await call(keepE, "POST", `/swaps/${r.body.swapId}/answer`, { action: "withdraw" })).status,
    ).toBe(200);
    expect(await cardIds(keepE)).toContain(offerId);
  });

  it("a declined request brings the offer back into my deck, and the decline is shown to me", async () => {
    const offerId = await offerOf("M4");
    const r = await yes(keepF, offerId);
    expect(await cardIds(keepF)).not.toContain(offerId);
    expect(
      (
        await call(giverM, "POST", `/swaps/${r.body.swapId}/answer`, {
          action: "decline",
          reason: "Gerade nicht",
        })
      ).status,
    ).toBe(200);
    expect(await cardIds(keepF)).toContain(offerId);
    expect((await swaps(keepF)).sent.find((s) => s.swapId === r.body.swapId)?.status).toBe(
      "declined",
    );
  });

  it("the answer to an offer I requested is refused as already requested and stores nothing (P-10)", async () => {
    const offerId = await offerOf("M5");
    expect((await yes(keepB, offerId)).status).toBe(201);
    const put = await call(keepB, "PUT", `/exchange/match/${offerId}/answer`, {
      answer: "later",
      timeZone: "Europe/Berlin",
    });
    expect(put).toMatchObject({ status: 409, body: { error: { code: "swap.already_requested" } } });
    expect((await deck(keepB)).entries.map((e) => e.offerId)).not.toContain(offerId);
  });

  it("US-TAU-07 names all_requested when every offer that matches my wishlist has my open request", async () => {
    await offerOf("M6");
    await drain(keepG, (offerId) => yes(keepG, offerId));
    expect(await cardIds(keepG)).toEqual([]);
    expect((await deck(keepG)).empty).toBe("all_requested");
  });

  it("US-TAU-07 names all_answered when no card is left because my Later holds the rest", async () => {
    await offerOf("M7");
    await drain(keepH, (offerId) =>
      call(keepH, "PUT", `/exchange/match/${offerId}/answer`, {
        answer: "later",
        timeZone: "Europe/Berlin",
      }),
    );
    expect(await cardIds(keepH)).toEqual([]);
    expect((await deck(keepH)).empty).toBe("all_answered");
  });
});

describe("US-QS-30 the date of a waiting handover confirmation through the API", () => {
  const dayIn = (at: Date) => at.toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" });

  it("US-QS-30 a date before the day the swap was accepted is refused for both sides, the acceptance day counts", async () => {
    const { swapId } = await accepted("qs30");
    // The database stamps the acceptance, so the app clock runs on the real time here.
    clockNow = new Date();
    const mine = (await swaps(subA)).received as { swapId: string; decidedAt?: string }[];
    const sent = (await swaps(subA)).sent as { swapId: string; decidedAt?: string }[];
    const at = new Date([...mine, ...sent].find((s) => s.swapId === swapId)?.decidedAt as string);
    const before = dayIn(new Date(at.getTime() - 86_400_000));
    for (const sub of [subA, subB]) {
      const r = await confirm(sub, swapId, { date: before });
      expect(r).toMatchObject({
        status: 400,
        body: { error: { code: "input.invalid", details: [{ field: "date" }] } },
      });
    }
    expect((await confirm(subA, swapId, { date: dayIn(at) })).body).toMatchObject({
      status: "waiting",
    });
    clockNow = NOW;
  });
});
