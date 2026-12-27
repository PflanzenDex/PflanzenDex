import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdTaxonLock, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { expectExactKeys } from "../../exact-keys-test-helpers";
import { EXCHANGE_OFFER } from "./exchange-shapes.test-helpers";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-SOZ-09: the offers of friends and requesting them through the API (real PostgreSQL).
let pool: Pool;
let admin: Pool; // superuser fixture pool: cross-tenant setup and cleanup (QG-D1)
const [subA, subB, subC, subD, subOp] = [0, 1, 2, 3, 4].map(() => `soz9-${randomUUID()}`) as [
  string,
  string,
  string,
  string,
  string,
];
// Approves species for the merge test: holds the taxon lock so a parallel taxonomy build sees a stable catalog (#646).
let releaseTaxa: (() => Promise<void>) | undefined;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: `Name ${sub.slice(-4)}`, email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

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
  return { status: res.status, body: await res.json() };
}

const tz = "timeZone=Europe%2FBerlin";
// Every account keeps its own, unapproved species proposal: no review, so no taxon lock; a friend sees such a species as
// unknown (P-05). The approved species are covered by exchange-species.test.ts.
const speciesOf: Record<string, string> = {};
const specimen = async (sub: string, marker: string) =>
  (
    await call(sub, "POST", "/specimens", {
      timeZone: "Europe/Berlin",
      speciesId: speciesOf[sub],
      marker,
    })
  ).body.id as string;
const share = (sub: string, id: string) =>
  call(sub, "PUT", `/sharing/specimens/${id}`, { share: "friends" });
async function befriend(inviter: string, redeemer: string) {
  const { code } = (await call(inviter, "POST", "/friends/invitations", {})).body;
  await call(redeemer, "POST", "/friends/requests", { code });
  const incoming = (await call(inviter, "GET", "/friends/requests")).body.incoming as {
    id: string;
  }[];
  await call(inviter, "POST", `/friends/requests/${incoming[0]?.id}/answer`, {
    decision: "accept",
  });
}
const offer = async (sub: string, marker: string, extra: Record<string, unknown> = {}) => {
  const id = await specimen(sub, marker);
  await share(sub, id);
  const r = await call(sub, "POST", "/offers", {
    specimenId: id,
    type: "cutting",
    mode: "swap",
    ...extra,
  });
  return { specimenId: id, offerId: r.body.id as string };
};
const exchange = (sub: string | null, query = "") =>
  call(sub, "GET", `/exchange/offers?${tz}${query}`);

/** The reply of a setup call, which must answer `status`; any other answer stops the test here, with the reply (issue 2996). */
function setupReply(what: string, r: Response, status: number): Response {
  if (r.status !== status)
    throw new Error(`${what} answered ${r.status}, expected ${status}: ${JSON.stringify(r.body)}`);
  return r;
}
// Issue 2971: the Latin names of the private proposals of this file are unique by construction. Two proposals of one account
// with the same normalized name answer 409 species.duplicate (FR-BES-03). A name word takes letters only (core
// naming/name.ts), so the run tag maps every hex digit to a letter, and a counter follows it (as sharing.test.ts does).
const toLetters = (hex: string) =>
  hex.replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
const runTag = toLetters(randomUUID().slice(0, 8));
let proposals = 0;
const proposalName = () => `Exchangus${runTag}${toLetters((++proposals).toString(16))} privatus`;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin);
  await migrate(pool);
  app = createApp({ reviewer, pool });
  for (const sub of [subA, subB, subC, subD, subOp]) await call(sub, "GET", "/account");
  await admin.query(
    "insert into account_role (account, role) select id, 'operator' from account where subject = $1",
    [subOp],
  );
  for (const sub of [subA, subB])
    speciesOf[sub] = (
      await call(sub, "POST", "/species", {
        latinName: `Exchangus${randomUUID()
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
  await befriend(subA, subB);
});
afterAll(async () => {
  const accounts = "select id from account where subject = any($1)";
  const subs = [[subA, subB, subC, subD, subOp]];
  await admin.query(`delete from swap where account_id in (${accounts})`, subs);
  await admin.query(`delete from offer where account_id in (${accounts})`, subs);
  await admin.query(`delete from specimen where account_id in (${accounts})`, subs);
  // A merged proposal's case points at its target species (RESTRICT) and its species at the case: species, then case.
  const merged = "select object_id from review_case where status = 'merged' and account_id in";
  await admin.query(`delete from species where id in (${merged} (${accounts}))`, subs);
  await admin.query(
    `delete from review_case where status = 'merged' and account_id in (${accounts})`,
    subs,
  );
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

describe("US-SOZ-09 the exchange list through the API", () => {
  it("without a token 401; a bad time zone, type or lack filter 400 with the field", async () => {
    expect((await exchange(null)).status).toBe(401);
    expect((await call(subB, "GET", "/exchange/offers")).status).toBe(400);
    expect((await exchange(subB, "&type=tree")).body.error.details).toEqual([
      { field: "type", code: "input.invalid" },
    ]);
    expect((await exchange(subB, "&lack=maybe")).status).toBe(400);
  });

  it("a friend sees the open offer with health and the name of the giver, an unapproved species stays unknown (P-05); a stranger sees nothing", async () => {
    const o = await offer(subA, "L1", { note: "Gut bewurzelt" });
    const mine = (await exchange(subB)).body.offers.find(
      (x: { offerId: string }) => x.offerId === o.offerId,
    );
    expect(mine).toMatchObject({
      speciesLatin: null,
      speciesGerman: null,
      type: "cutting",
      mode: "swap",
      lack: null,
      onWishlist: false,
      requested: false,
      note: "Gut bewurzelt",
      health: { treatmentOpen: false, lastTreated: null },
    });
    expect(mine.ownerName).toBeTruthy();
    expect((await exchange(subC)).body.offers).toEqual([]);
    expect(
      (await exchange(subA)).body.offers.map((x: { offerId: string }) => x.offerId),
    ).not.toContain(o.offerId);
  });

  it.each([
    ["without a marker", false],
    ["with a marker", true],
  ])(
    "US-SOZ-09 US-SOZ-04 FR-BES-11 the offered specimen of a private proposal %s is named 'unbekannte Art', never by its stored name or marker",
    async (_label, withMarker) => {
      const unique = randomUUID().slice(0, 8);
      const latinName = proposalName();
      const germanName = `Privatvorschlag ${unique}`;
      const species = setupReply(
        "a proposal species of the setup",
        await call(subA, "POST", "/species", {
          latinName,
          germanName,
          difficulty: 2,
          standardLevel: 2,
          lightDemandLux: 15000,
          growthMeasure: "rosette_diameter",
          etiolationSigns: "Rosette streckt sich.",
          successCriteria: "Dichte, flache Rosette.",
          source: "RHS",
        }),
        201,
      ).body.id as string;
      const marker = `Marke${unique}`;
      const specimenId = setupReply(
        "a specimen of the setup",
        await call(subA, "POST", "/specimens", {
          timeZone: "Europe/Berlin",
          speciesId: species,
          ...(withMarker ? { marker } : {}),
        }),
        201,
      ).body.id as string;
      setupReply("the share of the setup", await share(subA, specimenId), 200);
      const made = setupReply(
        "the offer of the setup",
        await call(subA, "POST", "/offers", {
          specimenId,
          type: "cutting",
          mode: "give_away",
        }),
        201,
      );
      try {
        const list = (await exchange(subB)).body;
        const shown = list.offers.find((x: { offerId: string }) => x.offerId === made.body.id);
        expect(shown).toMatchObject({
          specimenName: "unbekannte Art",
          speciesLatin: null,
          speciesGerman: null,
        });
        const json = JSON.stringify(list);
        for (const text of [latinName, germanName, ...(withMarker ? [marker] : [])])
          expect(json).not.toContain(text);
      } finally {
        // The later tests count the open offers of Anna.
        await call(subA, "POST", `/offers/${made.body.id}/withdraw`, {});
      }
    },
  );

  it("US-SOZ-09 FR-BES-11 a proposal merged into an approved species: friends see the name of the approved species, not the stored name of the proposal", async () => {
    const unique = randomUUID().slice(0, 8);
    const newSpecies = async (sub: string, latinName: string, germanName: string) =>
      (
        await call(sub, "POST", "/species", {
          latinName,
          germanName,
          difficulty: 2,
          standardLevel: 2,
          lightDemandLux: 15000,
          growthMeasure: "rosette_diameter",
          etiolationSigns: "Rosette streckt sich.",
          successCriteria: "Dichte, flache Rosette.",
          source: "RHS",
        })
      ).body.id as string;
    const caseOf = async (speciesId: string) =>
      (
        (await call(subOp, "GET", "/review")).body.entries as {
          species: { id: string } | null;
          reviewCase: { id: string };
        }[]
      ).find((e) => e.species?.id === speciesId)?.reviewCase.id;
    const targetGerman = `Zielpflanze ${unique}`;
    const target = await newSpecies(
      subB,
      `Exchangus${unique.replace(/[0-9-]/g, "x")} approbatus`,
      targetGerman,
    );
    const approved = await call(subOp, "POST", `/review/${await caseOf(target)}/decide`, {
      status: "reviewed",
    });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const proposalGerman = `Privatvorschlag ${unique}`;
    const proposal = await newSpecies(subA, proposalName(), proposalGerman);
    const specimenId = (
      await call(subA, "POST", "/specimens", { timeZone: "Europe/Berlin", speciesId: proposal })
    ).body.id as string;
    await share(subA, specimenId);
    const made = await call(subA, "POST", "/offers", {
      specimenId,
      type: "cutting",
      mode: "give_away",
    });
    const merged = await call(subOp, "POST", `/review/${await caseOf(proposal)}/merge`, {
      targetSpeciesId: target,
    });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    try {
      const list = (await exchange(subB)).body;
      const shown = list.offers.find((x: { offerId: string }) => x.offerId === made.body.id);
      expect(shown).toMatchObject({ specimenName: targetGerman, speciesGerman: targetGerman });
      expect(JSON.stringify(list)).not.toContain(proposalGerman);
    } finally {
      await call(subA, "POST", `/offers/${made.body.id}/withdraw`, {});
    }
  });

  it("US-QG-05 QG-D2 the exchange list carries the offer fields and the health reason and date, and no account id", async () => {
    const id = await specimen(subA, "Q1");
    await share(subA, id);
    const planned = await call(subA, "POST", "/treatments", {
      specimenIds: [id],
      reason: "Wollläuse",
      date: "2026-10-01",
    });
    expect(planned.status).toBeLessThan(300);
    const treatmentId = planned.body.treatments[0].id as string;
    expect(
      (
        await call(subA, "POST", `/treatments/${treatmentId}/complete`, {
          timeZone: "Europe/Berlin",
        })
      ).status,
    ).toBe(200);
    const created = await call(subA, "POST", "/offers", {
      specimenId: id,
      type: "cutting",
      mode: "swap",
      wish: "Tausch gegen Sukkulenten",
      note: "Gut bewurzelt",
      confirmTreatment: true,
    });
    expect(created.status).toBe(201);
    const body = (await exchange(subB)).body;
    const mine = body.offers.find((x: { offerId: string }) => x.offerId === created.body.id);
    // The treated offer is non-null here, so the nested health keys are checked too (see expectExactKeys).
    expect(mine.health.lastTreated).not.toBeNull();
    expect(mine.health.lastTreated).toEqual({
      reason: "Wollläuse",
      doneAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expectExactKeys(mine.health.lastTreated, { reason: true, doneAt: true }, "health.lastTreated");
    expectExactKeys(body, { offers: [EXCHANGE_OFFER] }, "GET /exchange/offers");
  });

  it("an offer is hidden when the specimen is not shared (P-05) and filters narrow the list", async () => {
    const id = await specimen(subA, "L2");
    const unshared = await call(subA, "POST", "/offers", {
      specimenId: id,
      type: "plant",
      mode: "swap",
    });
    expect(unshared.status).toBe(409);
    const plant = await offer(subA, "L3", { type: "plant" });
    const ids = async (q: string) =>
      (await exchange(subB, q)).body.offers.map((x: { offerId: string }) => x.offerId);
    expect(await ids("&type=plant")).toEqual([plant.offerId]);
    // A species that is unknown is not "lacking" (P-08), so the filter leaves it out.
    expect(await ids("&lack=true")).toEqual([]);
  });
  it("US-SOZ-09 NFR-12 P-05 the phase of a friend's offer comes from the owner's own species; a stranger sees no offer", async () => {
    // A dormancy period that spans the whole year: the phase is "dormancy" on every day (the test does not depend on today).
    const species = await call(subA, "POST", "/species", {
      latinName: `Dormancus${randomUUID()
        .replace(/[0-9-]/g, "x")
        .slice(0, 8)} novus`,
      difficulty: 2,
      standardLevel: 2,
      lightDemandLux: 15000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
      source: "RHS",
      dormancyFrom: "01-01",
      dormancyUntil: "12-31",
    });
    const specimenId = (
      await call(subA, "POST", "/specimens", {
        timeZone: "Europe/Berlin",
        speciesId: species.body.id,
        marker: "Dormant",
      })
    ).body.id as string;
    await share(subA, specimenId);
    const made = await call(subA, "POST", "/offers", {
      specimenId,
      type: "cutting",
      mode: "swap",
    });
    expect(made.status).toBe(201);
    const seen = (await exchange(subB)).body.offers.find(
      (x: { offerId: string }) => x.offerId === made.body.id,
    );
    expect(seen).toMatchObject({ phase: "dormancy" });
    expect((await exchange(subC)).body.offers).toEqual([]);
    const own = (await call(subA, "GET", `/offers?${tz}`)).body.offers.find(
      (x: { id: string }) => x.id === made.body.id,
    );
    expect(own).toMatchObject({ phase: "dormancy" });
  });
});

describe("US-SOZ-09 'Everything private' hides the offers (P-05)", () => {
  const profile = (private_: boolean) =>
    call(subA, "PUT", "/account/profile", {
      displayName: "Anna",
      timeZone: "Europe/Berlin",
      everythingPrivate: private_,
      noRecommendations: false,
      notifications: {},
    });

  it("while the owner is 'Everything private' friends see no offer and cannot request it; switching it off brings it back", async () => {
    const o = await offer(subA, "P1");
    expect((await exchange(subB)).body.offers.map((x: { offerId: string }) => x.offerId)).toContain(
      o.offerId,
    );
    await profile(true);
    try {
      expect(
        (await exchange(subB)).body.offers.map((x: { offerId: string }) => x.offerId),
      ).not.toContain(o.offerId);
      expect((await call(subB, "POST", `/offers/${o.offerId}/request`, {})).status).toBe(404);
    } finally {
      await profile(false);
    }
    expect((await exchange(subB)).body.offers.map((x: { offerId: string }) => x.offerId)).toContain(
      o.offerId,
    );
  });
});

describe("US-SOZ-09 the privacy switch of another account never hides an offer (regression of migration 0044)", () => {
  it("the viewer's own 'Everything private' neither hides a friend's offers nor blocks a request", async () => {
    const o = await offer(subA, "P2");
    await call(subB, "PUT", "/account/profile", {
      displayName: "Ben",
      timeZone: "Europe/Berlin",
      everythingPrivate: true,
      noRecommendations: false,
      notifications: {},
    });
    try {
      expect(
        (await exchange(subB)).body.offers.map((x: { offerId: string }) => x.offerId),
      ).toContain(o.offerId);
      expect((await call(subB, "POST", `/offers/${o.offerId}/request`, {})).status).toBe(201);
    } finally {
      await call(subB, "PUT", "/account/profile", {
        displayName: "Ben",
        timeZone: "Europe/Berlin",
        everythingPrivate: false,
        noRecommendations: false,
        notifications: {},
      });
    }
  });
});

describe("US-SOZ-09 requesting an offer through the API", () => {
  const request = (sub: string | null, id: string, body: unknown = {}, key?: string | null) =>
    call(sub, "POST", `/offers/${id}/request`, body, key);

  it("without a token 401, without Idempotency-Key 400, bad input 400", async () => {
    const o = await offer(subA, "R0");
    expect((await request(null, o.offerId)).status).toBe(401);
    expect((await request(subB, o.offerId, {}, null)).status).toBe(400);
    expect((await request(subB, o.offerId, { counterText: "" })).status).toBe(400);
  });

  it("creates the request, marks the offer as requested and shows the swap on both sides; the same key answers once", async () => {
    const o = await offer(subA, "R1");
    const key = randomUUID();
    const first = await request(subB, o.offerId, { counterText: "Ein Ableger bitte" }, key);
    expect(first.status).toBe(201);
    expect(first.body.swapId).toEqual(expect.any(String));
    expect(
      (await request(subB, o.offerId, { counterText: "Ein Ableger bitte" }, key)).body,
    ).toEqual(first.body);
    const rows = await admin.query(
      "select role, status from swap where swap_id = $1 order by role",
      [first.body.swapId],
    );
    expect(rows.rows).toEqual([
      { role: "giver", status: "requested" },
      { role: "recipient", status: "requested" },
    ]);
    const listed = (await exchange(subB)).body.offers.find(
      (x: { offerId: string }) => x.offerId === o.offerId,
    );
    expect(listed.requested).toBe(true);
  });

  it("a second request from me is 409 swap.already_requested, my own offer 409 swap.own_offer, an unknown or foreign offer 404", async () => {
    const o = await offer(subA, "R2");
    await request(subB, o.offerId);
    expect(await request(subB, o.offerId)).toMatchObject({
      status: 409,
      body: { error: { code: "swap.already_requested" } },
    });
    expect(await request(subA, o.offerId)).toMatchObject({
      status: 409,
      body: { error: { code: "swap.own_offer" } },
    });
    expect(await request(subB, randomUUID())).toMatchObject({
      status: 404,
      body: { error: { code: "offer.not_found" } },
    });
    expect(await request(subD, o.offerId)).toMatchObject({
      status: 404,
      body: { error: { code: "offer.not_found" } },
    });
  });

  it("an own shared specimen is the counter-offer; one that is not shared, foreign, or for a gift is refused", async () => {
    const swapOffer = await offer(subA, "R3");
    const gift = await offer(subA, "R4", { mode: "give_away" });
    const mineShared = await specimen(subB, "G1");
    await share(subB, mineShared);
    const mineSecret = await specimen(subB, "G2");
    expect(
      (await request(subB, swapOffer.offerId, { counterSpecimenId: mineSecret })).body.error.code,
    ).toBe("swap.counter_not_shared");
    expect(
      (await request(subB, gift.offerId, { counterSpecimenId: mineShared })).body.error.code,
    ).toBe("swap.counter_not_allowed");
    expect(
      (await request(subB, swapOffer.offerId, { counterSpecimenId: swapOffer.specimenId })).body
        .error.code,
    ).toBe("specimen.not_found");
    const ok = await request(subB, swapOffer.offerId, { counterSpecimenId: mineShared });
    expect(ok.status).toBe(201);
    const row = await admin.query(
      "select counter_name from swap where swap_id = $1 and role = 'giver'",
      [ok.body.swapId],
    );
    expect(row.rows[0].counter_name).toBeTruthy();
  });

  it("a withdrawn offer cannot be requested (404 offer.not_found, the answer of an ended offer too)", async () => {
    const o = await offer(subA, "R5");
    await call(subA, "POST", `/offers/${o.offerId}/withdraw`, {});
    expect(await request(subB, o.offerId)).toMatchObject({
      status: 404,
      body: { error: { code: "offer.not_found" } },
    });
  });
});
