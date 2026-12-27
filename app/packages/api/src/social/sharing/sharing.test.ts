import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, holdTaxonLock } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { expectExactKeys, type KeyShape } from "../../exact-keys-test-helpers";

// US-QG-05 QG-D2: the whitelisted fields of a shared specimen (US-SOZ-04) and of a collection card (US-SOZ-07).
const SHARED_SPECIMEN: KeyShape = {
  id: true,
  speciesLatin: true,
  speciesGerman: true,
  name: true,
  caughtAt: true,
  isCutting: true,
  photoShared: true,
  photo: true,
};
const COLLECTION_CARD: KeyShape = {
  speciesId: true,
  speciesLatin: true,
  speciesGerman: true,
  specimens: true,
  cuttings: true,
  firstCaught: true,
  iHave: true,
  photo: { specimenId: true, version: true },
  imageUrl: true,
};

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-SOZ-04, US-SOZ-03: what friends see, through the API (real PostgreSQL).
let pool: Pool;
let admin: Pool; // superuser fixture pool: cross-tenant setup and cleanup (QG-D1)
// Approves species: holds the taxon lock so a parallel taxonomy build sees a stable catalog (#646).
let releaseTaxa: (() => Promise<void>) | undefined;
const [subA, subB, subC, subOp] = [0, 1, 2, 3].map(() => `soz4-${randomUUID()}`) as [
  string,
  string,
  string,
  string,
];
const NAMES: Record<string, string> = {
  [subA]: "Anna",
  [subB]: "Ben",
  [subC]: "Cleo",
  [subOp]: "Op",
};
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: NAMES[sub] ?? "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  if (method !== "GET") headers["idempotency-key"] = randomUUID();
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}

/**
 * The reply of a setup call, which must answer `status`. Any other answer stops the test here, with the reply: a 409 or a
 * 400 of a setup call used to leave `.body.id` undefined, and the later calls then failed far from their cause (issue 2996).
 */
function setupReply(what: string, r: Response, status: number): Response {
  if (r.status !== status)
    throw new Error(`${what} answered ${r.status}, expected ${status}: ${JSON.stringify(r.body)}`);
  return r;
}

// Issue 2996: the Latin names of this file are unique by construction. A name word takes letters and hyphens only
// (core naming/name.ts), and two proposals of one account with the same normalized Latin name answer 409
// species.duplicate (FR-BES-03). So a name is a letters-only run tag (8 random hex digits, each mapped to a letter, no
// collapse) plus a counter, never 8 random characters with the digits replaced by one letter.
const toLetters = (hex: string) =>
  hex.replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));
const runTag = toLetters(randomUUID().slice(0, 8));
let proposals = 0;
const latin = `Sozialis${runTag} amicus`;
let speciesId = "";
let annaSpecimen = "";
let annaMarked = "";
let friendOfBen = ""; // Ben's friendship id for Anna
let friendOfAnna = "";

const newSpecimen = async (sub: string, name: string, marker?: string) =>
  setupReply(
    "a specimen of the setup",
    await call(sub, "POST", "/specimens", {
      timeZone: "Europe/Berlin",
      speciesId,
      marker: marker ?? null,
      ...(marker ? {} : { name }),
    }),
    201,
  ).body as { id: string };

// A specimen of a private catalog proposal of Anna (FR-BES-11): the species is not approved, so friends learn none of its
// names (P-05). A third plant of one species needs a marker on each, so every specimen gets a species of its own. Its
// stored name is the species name, with a marker the species name and the marker (DM-BES-03).
const proposalSpecimen = async (marker?: string) => {
  proposals += 1;
  const latinName = `Sozialis${runTag}${toLetters(proposals.toString(16))} privatus`;
  const germanName = `Privatvorschlag ${randomUUID().slice(0, 8)}`;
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
  const id = setupReply(
    "a proposal specimen of the setup",
    await call(subA, "POST", "/specimens", {
      timeZone: "Europe/Berlin",
      speciesId: species,
      ...(marker ? { marker } : {}),
    }),
    201,
  ).body.id as string;
  return { id, speciesId: species, latinName, germanName, marker: marker ?? null };
};
type Proposal = Awaited<ReturnType<typeof proposalSpecimen>>;
const newMarker = () => `Marke${randomUUID().slice(0, 8)}`;

// Issue 2714 (2026-11-30): friends see this text as the name of a specimen of a private proposal.
const UNKNOWN_SPECIES = "unbekannte Art";

/** No friend output carries a name or the marker of a private proposal (P-05, FR-BES-11). */
function expectNoProposalText(body: unknown, p: Proposal) {
  const json = JSON.stringify(body);
  for (const text of [p.latinName, p.germanName, ...(p.marker ? [p.marker] : [])])
    expect(json).not.toContain(text);
}

/** The review case of a species in the review list (operators only); a species that is not listed stops the test. */
async function reviewCaseOf(species: string): Promise<string> {
  const entries = (await call(subOp, "GET", "/review")).body.entries as {
    species: { id: string } | null;
    reviewCase: { id: string };
  }[];
  const entry = entries.find((e) => e.species?.id === species);
  if (!entry) throw new Error(`species ${species} is not in the review list`);
  return entry.reviewCase.id;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin);
  await migrate(pool);
  app = createApp({ reviewer, pool });
  for (const sub of [subA, subB, subC, subOp]) await call(sub, "GET", "/account");
  await admin.query(
    "insert into account_role (account, role) select id, 'operator' from account where subject = $1",
    [subOp],
  );
  speciesId = setupReply(
    "the species of the setup",
    await call(subA, "POST", "/species", {
      latinName: latin,
      germanName: "Freundespflanze",
      difficulty: 2,
      standardLevel: 2,
      lightDemandLux: 15000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
      source: "RHS",
    }),
    201,
  ).body.id;
  // A new species is a private proposal; friends learn species names only after the review approved it (P-05).
  const decision = await call(subOp, "POST", `/review/${await reviewCaseOf(speciesId)}/decide`, {
    status: "reviewed",
  });
  setupReply("the approval of the species of the setup", decision, 200);
  annaSpecimen = (await newSpecimen(subA, "Anna Eins")).id;
  annaMarked = (await newSpecimen(subA, "x", "M1")).id;
  await newSpecimen(subB, "Ben Eins");
  const { code } = (await call(subA, "POST", "/friends/invitations", {})).body;
  await call(subB, "POST", "/friends/requests", { code });
  const incoming = (await call(subA, "GET", "/friends/requests")).body.incoming[0].id;
  await call(subA, "POST", `/friends/requests/${incoming}/answer`, { decision: "accept" });
  friendOfAnna = (await call(subA, "GET", "/friends")).body.friends[0].id;
  friendOfBen = (await call(subB, "GET", "/friends")).body.friends[0].id;
});
afterAll(async () => {
  const accounts = "select id from account where subject = any($1)";
  const subs = [[subA, subB, subC, subOp]];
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
  await admin.query("delete from account where subject = any($1)", subs);
  await pool.end();
  await releaseTaxa?.();
  await admin.end();
});

describe("US-SOZ-04 sharing settings", () => {
  it("US-SOZ-04 without a token: 401; everything is private by default", async () => {
    expect((await call(null, "GET", "/sharing")).status).toBe(401);
    expect(
      (await call(null, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "friends" })).status,
    ).toBe(401);
    expect((await call(subA, "GET", "/sharing")).body).toEqual({ shared: [] });
    expect((await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body).toEqual({
      specimens: [],
    });
  });

  it("US-SOZ-04 invalid input: 400; a foreign or unknown specimen: 404, nothing written (P-04)", async () => {
    expect(
      (await call(subA, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "world" })).status,
    ).toBe(400);
    expect(
      await call(subB, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "friends" }),
    ).toMatchObject({
      status: 404,
      body: { error: { code: "specimen.not_found" } },
    });
    expect((await call(subA, "GET", "/sharing")).body).toEqual({ shared: [] });
  });
});

describe("US-SOZ-04 what a friend sees", () => {
  it("US-SOZ-04 shares one specimen; the friend sees only the whitelisted facts", async () => {
    expect(
      await call(subA, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "friends" }),
    ).toMatchObject({
      status: 200,
      body: { share: "friends", photos: false },
    });
    const { specimens } = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    expect(specimens).toHaveLength(1);
    expect(specimens[0]).toMatchObject({
      id: annaSpecimen,
      speciesLatin: latin,
      speciesGerman: "Freundespflanze",
      name: "Freundespflanze",
      isCutting: false,
      photoShared: false,
      photo: null,
    });
    expect(Object.keys(specimens[0]).sort()).toEqual([
      "caughtAt",
      "id",
      "isCutting",
      "name",
      "photo",
      "photoShared",
      "speciesGerman",
      "speciesLatin",
    ]);
  });

  it("US-QG-05 QG-D2 the friend's shared view carries the whitelisted specimen fields and nothing else", async () => {
    const body = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    expectExactKeys(body, { specimens: [SHARED_SPECIMEN] }, "GET /friends/:id/shared");
  });

  it("US-SOZ-04 a marker never reaches a friend: the name is the species name alone", async () => {
    await call(subA, "PUT", `/sharing/specimens/${annaMarked}`, { share: "friends" });
    const { specimens } = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    const marked = specimens.find((s: { id: string }) => s.id === annaMarked);
    expect(marked.name).toBe("Freundespflanze");
    expect(JSON.stringify(specimens)).not.toContain("M1");
  });

  it("US-SOZ-03 the friend list counts the species shared with me that I have caught too; unknown when nothing is shared", async () => {
    expect((await call(subB, "GET", "/friends")).body.friends[0].sharedSpecies).toBe(1);
    expect((await call(subA, "GET", "/friends")).body.friends[0].sharedSpecies).toBeNull();
    expect(JSON.stringify((await call(subB, "GET", "/friends")).body)).not.toContain("accountId");
  });

  it("US-SOZ-04 a stranger gets 404 for the friendship id and no data; the owner sees only the friendship of others as not found", async () => {
    expect(await call(subC, "GET", `/friends/${friendOfBen}/shared`)).toMatchObject({
      status: 404,
      body: { error: { code: "friend.not_found" } },
    });
  });

  it("US-SOZ-04 'Everything private' suspends all sharing without deleting it", async () => {
    const profile = (await call(subA, "GET", "/account/profile")).body;
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: true });
    expect((await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body).toEqual({
      specimens: [],
    });
    expect((await call(subB, "GET", "/friends")).body.friends[0].sharedSpecies).toBeNull();
    expect((await call(subA, "GET", "/sharing")).body.shared).toHaveLength(2);
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: false });
    expect((await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body.specimens).toHaveLength(
      2,
    );
  });

  it("US-SOZ-04 withdrawing takes effect at once; the bulk action covers every active specimen of a species", async () => {
    await call(subA, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "private" });
    expect((await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body.specimens).toHaveLength(
      1,
    );
    expect(
      await call(subA, "PUT", `/sharing/species/${speciesId}`, { share: "friends" }),
    ).toMatchObject({
      status: 200,
      body: { changed: 2 },
    });
    const ids = (await call(subA, "GET", "/sharing")).body.shared.map(
      (r: { specimenId: string }) => r.specimenId,
    );
    expect(ids.sort()).toEqual([annaSpecimen, annaMarked].sort());
  });

  it("US-SOZ-14 SP-2 SP-9 a photo is switched on for one plant; the bulk action keeps it, starts a new share with the photo off and never switches one on", async () => {
    const photosOf = async () =>
      Object.fromEntries(
        (await call(subA, "GET", "/sharing")).body.shared.map(
          (r: { specimenId: string; photos: boolean }) => [r.specimenId, r.photos],
        ),
      );
    expect(await photosOf()).toEqual({ [annaSpecimen]: false, [annaMarked]: false });
    expect(
      await call(subA, "PUT", `/sharing/specimens/${annaMarked}`, {
        share: "friends",
        photos: true,
      }),
    ).toMatchObject({ status: 200, body: { share: "friends", photos: true } });
    expect(await photosOf()).toEqual({ [annaSpecimen]: false, [annaMarked]: true });
    await call(subA, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "private" });
    expect(
      await call(subA, "PUT", `/sharing/species/${speciesId}`, { share: "friends" }),
    ).toMatchObject({ status: 200, body: { changed: 2 } });
    expect(await photosOf()).toEqual({ [annaSpecimen]: false, [annaMarked]: true });
    expect(
      await call(subA, "PUT", `/sharing/species/${speciesId}`, { share: "friends", photos: true }),
    ).toMatchObject({ status: 200, body: { changed: 2 } });
    expect(await photosOf()).toEqual({ [annaSpecimen]: false, [annaMarked]: true });
    await call(subA, "PUT", `/sharing/species/${speciesId}`, { share: "private" });
    await call(subA, "PUT", `/sharing/species/${speciesId}`, { share: "friends" });
    expect(await photosOf()).toEqual({ [annaSpecimen]: false, [annaMarked]: false });
    const { specimens } = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    expect(specimens.map((s: { photoShared: boolean }) => s.photoShared)).toEqual([false, false]);
  });

  it("US-SOZ-07 the friend's collection as cards with 'you have it'; strangers get 404 (P-05)", async () => {
    const stranger = await call(subC, "GET", `/friends/${friendOfBen}/collection`);
    expect(stranger).toMatchObject({ status: 404, body: { error: { code: "friend.not_found" } } });
    await call(subA, "PUT", `/sharing/species/${speciesId}`, { share: "friends" });
    const r = await call(subB, "GET", `/friends/${friendOfBen}/collection`);
    expect(r.body.friend).toEqual({ name: "Anna" });
    expect(r.body.cards).toHaveLength(1);
    expect(r.body.cards[0]).toMatchObject({
      speciesId,
      speciesLatin: latin,
      speciesGerman: "Freundespflanze",
      specimens: 2,
      iHave: true,
      photo: null,
      imageUrl: null,
    });
    expect(Object.keys(r.body.cards[0]).sort()).toEqual(
      [
        "cuttings",
        "firstCaught",
        "iHave",
        "imageUrl",
        "photo",
        "specimens",
        "speciesGerman",
        "speciesId",
        "speciesLatin",
      ].sort(),
    );
  });

  it("US-SOZ-07 US-QS-32 US-QG-05 QG-D2 the card carries the catalog picture of its species by the Latin name, public data and no photo of the friend", async () => {
    const PICTURE = "https://upload.wikimedia.org/soz7/freundespflanze.jpg";
    // The catalog row of the species: its Latin name is unique to this run, the taxon lock of this file is held, and the row
    // is deleted again in finally, so no taxon row leaks.
    await admin.query(
      `insert into taxon (latin_name, status, accepted_name, genus, family, catalog_fingerprint, built_at, image_url, page_url)
       values ($1, 'resolved', $1, 'Sozialis', 'Testaceae', 'soz7', now(), $2, 'https://de.wikipedia.org/wiki/Soz7')`,
      [latin, PICTURE],
    );
    try {
      const r = await call(subB, "GET", `/friends/${friendOfBen}/collection`);
      expect(r.status).toBe(200);
      expect(r.body.cards[0]).toMatchObject({
        speciesLatin: latin,
        imageUrl: PICTURE,
        photo: null,
      });
      // The source page of the picture is the species page's business: the row carries the picture address only.
      expect(JSON.stringify(r.body)).not.toContain("wikipedia.org");
      expectExactKeys(
        r.body,
        { friend: { name: true }, cards: [COLLECTION_CARD] },
        "GET /friends/:id/collection",
      );
    } finally {
      await admin.query("delete from taxon where latin_name = $1", [latin]);
    }
  });

  it("US-SOZ-04 US-SOZ-07 the id of the species leaves with the card of the collection only, not with the shared list and not with the preview", async () => {
    const shared = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    const preview = (await call(subA, "GET", "/sharing/preview")).body;
    for (const list of [shared.specimens, preview.specimens]) {
      expect(list.length).toBeGreaterThan(0);
      for (const item of list) expect(item).not.toHaveProperty("speciesId");
    }
  });

  it("US-QG-05 QG-D2 the friend's collection carries the card fields and the friend's display name, nothing else", async () => {
    const r = await call(subB, "GET", `/friends/${friendOfBen}/collection`);
    expect(r.body.cards.length).toBeGreaterThan(0);
    expectExactKeys(
      r.body,
      { friend: { name: true }, cards: [COLLECTION_CARD] },
      "GET /friends/:id/collection",
    );
  });

  it("US-QS-05 FR-SOZ-01 location, growth notes and treatments never reach a friend, on any friend view", async () => {
    const secret = randomUUID().slice(0, 8);
    const location = (
      await call(subA, "POST", "/locations", {
        name: `Geheimort ${secret}`,
        kind: "indoor",
        lightZoneId: null,
      })
    ).body.id as string;
    const writes = [
      await call(subA, "POST", `/specimens/${annaSpecimen}/location`, { locationId: location }),
      await call(subA, "POST", `/specimens/${annaSpecimen}/measurements`, {
        timeZone: "Europe/Berlin",
        date: "2026-10-01",
        value: 7,
        note: `Geheimnotiz ${secret}`,
      }),
      await call(subA, "POST", "/treatments", {
        specimenIds: [annaSpecimen],
        reason: `Geheimbehandlung ${secret}`,
        date: "2026-10-10",
      }),
    ];
    // The secrets really are stored for the owner, so their absence below means something.
    for (const w of writes) expect(w.status).toBeLessThan(300);
    await call(subA, "PUT", `/sharing/specimens/${annaSpecimen}`, { share: "friends" });
    const seen = [
      await call(subB, "GET", `/friends/${friendOfBen}/shared`),
      await call(subB, "GET", `/friends/${friendOfBen}/collection`),
      await call(subB, "GET", "/friends"),
      await call(subB, "GET", "/feed?timeZone=Europe/Berlin"),
      await call(subB, "GET", "/feed/banner?timeZone=Europe/Berlin"),
    ];
    expect(seen[0]?.body.specimens.map((x: { id: string }) => x.id)).toContain(annaSpecimen);
    for (const r of seen) {
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.body)).not.toContain(secret);
    }
  });

  it("US-SOZ-04 PV-1 the preview is what the friend gets from the same shares, the repot day apart", async () => {
    const mine = (await call(subA, "GET", "/sharing/preview")).body;
    const theirs = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    const byId = (list: { id: string }[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
    expect(mine.specimens.length).toBeGreaterThan(0);
    expect(byId(mine.specimens)).toEqual(byId(theirs.specimens));
  });

  // FR-BES-11 and issue 2714: a specimen of a private proposal can be shared; the species stays
  // unknown to friends and the name of the specimen is the fixed text, never the stored name or the marker.
  describe.each([
    ["without a marker", false],
    ["with a marker", true],
  ])("US-SOZ-04 FR-BES-11 a shared specimen of a private proposal %s", (_label, withMarker) => {
    let p: Proposal;
    // What Ben sees before the share: the share adds exactly one card and one event of an unknown species.
    let before = { cards: 0, unknownEvents: 0 };
    const friendsView = (path: string) => call(subB, "GET", `/friends/${friendOfBen}${path}`);
    const unknownEvents = async () =>
      (
        (await call(subB, "GET", "/feed?timeZone=Europe/Berlin")).body.events as {
          speciesLatin: string | null;
          count: number;
        }[]
      ).filter((e) => e.speciesLatin === null);
    beforeAll(async () => {
      // Ben marks the feed as seen first, so the new share is news for the banner.
      const banner = (await call(subB, "GET", "/feed/banner?timeZone=Europe/Berlin")).body;
      await call(subB, "POST", "/feed/seen", { upTo: banner.asOf });
      before = {
        cards: (await friendsView("/collection")).body.cards.length,
        unknownEvents: (await unknownEvents()).length,
      };
      p = await proposalSpecimen(withMarker ? newMarker() : undefined);
      expect(
        (await call(subA, "PUT", `/sharing/specimens/${p.id}`, { share: "friends" })).status,
      ).toBe(200);
    });
    afterAll(async () => {
      await call(subA, "PUT", `/sharing/specimens/${p.id}`, { share: "private" });
    });

    it("US-QG-05 QG-D2 US-SOZ-04 FR-BES-11 GET /friends/:id/shared names it 'unbekannte Art' and carries no stored name, no species name, no marker", async () => {
      const body = (await friendsView("/shared")).body;
      const item = body.specimens.find((s: { id: string }) => s.id === p.id);
      expect(item).toMatchObject({
        speciesLatin: null,
        speciesGerman: null,
        name: UNKNOWN_SPECIES,
      });
      expectExactKeys(
        { specimens: [item] },
        { specimens: [SHARED_SPECIMEN] },
        "GET /friends/:id/shared",
      );
      expectNoProposalText(body, p);
    });

    it("US-SOZ-04 US-SOZ-07 FR-BES-11 the friend's collection card of it is an unknown species and carries no name and no marker", async () => {
      const body = (await friendsView("/collection")).body;
      // The share adds exactly one card; an unknown species is a card of its own per specimen.
      expect(body.cards).toHaveLength(before.cards + 1);
      const unknown = body.cards.filter(
        (c: { speciesLatin: string | null }) => c.speciesLatin === null,
      );
      expect(unknown).toHaveLength(1);
      const card = unknown[0];
      expect(card).toMatchObject({ speciesGerman: null, specimens: 1, cuttings: 0, iHave: null });
      expectExactKeys(
        { friend: body.friend, cards: [card] },
        { friend: { name: true }, cards: [COLLECTION_CARD] },
      );
      expect(JSON.stringify(body)).not.toContain(UNKNOWN_SPECIES);
      expectNoProposalText(body, p);
    });

    it("US-SOZ-05 US-SOZ-06 FR-BES-11 the feed and its banner show it as an unknown species and carry no name and no marker", async () => {
      const feed = (await call(subB, "GET", "/feed?timeZone=Europe/Berlin")).body;
      // The share adds exactly one event of an unknown species, for this one specimen.
      const events = await unknownEvents();
      expect(events).toHaveLength(before.unknownEvents + 1);
      expect(events.filter((e) => e.count === 1)).toHaveLength(1);
      expectNoProposalText(feed, p);
      const banner = (await call(subB, "GET", "/feed/banner?timeZone=Europe/Berlin")).body;
      expect(banner.items).toEqual([
        expect.objectContaining({ speciesLatin: null, speciesGerman: null, count: 1 }),
      ]);
      expectNoProposalText(banner, p);
    });

    it("US-SOZ-04 PV-3 FR-BES-11 GET /sharing/preview shows it as a friend sees it: 'unbekannte Art', no stored name, no marker", async () => {
      const body = (await call(subA, "GET", "/sharing/preview")).body;
      const item = body.specimens.find((s: { id: string }) => s.id === p.id);
      expect(item).toMatchObject({
        speciesLatin: null,
        speciesGerman: null,
        name: UNKNOWN_SPECIES,
      });
      expectNoProposalText(body, p);
    });
  });

  // FR-BES-11, US-BES-10: a reviewer merges the proposal into an approved species. The specimen follows the species and
  // keeps its stored name, the name of the never approved proposal; friends still see the species name only (review of
  // issue 2714).
  describe.each([
    ["without a marker", false],
    ["with a marker", true],
  ])(
    "US-SOZ-04 FR-BES-11 a specimen of a proposal merged into an approved species %s",
    (_label, withMarker) => {
      let p: Proposal;
      beforeAll(async () => {
        p = await proposalSpecimen(withMarker ? newMarker() : undefined);
        await call(subA, "PUT", `/sharing/specimens/${p.id}`, { share: "friends" });
        const reviewCase = await reviewCaseOf(p.speciesId);
        const merged = await call(subOp, "POST", `/review/${reviewCase}/merge`, {
          targetSpeciesId: speciesId,
        });
        expect(merged.status).toBe(200);
      });
      afterAll(async () => {
        await call(subA, "PUT", `/sharing/specimens/${p.id}`, { share: "private" });
      });

      it("US-SOZ-04 FR-BES-11 friends and the preview see the name of the approved species, never the stored name of the proposal or the marker", async () => {
        const shared = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
        const preview = (await call(subA, "GET", "/sharing/preview")).body;
        for (const body of [shared, preview]) {
          const item = body.specimens.find((x: { id: string }) => x.id === p.id);
          expect(item).toMatchObject({
            speciesLatin: latin,
            speciesGerman: "Freundespflanze",
            name: "Freundespflanze",
          });
          expectNoProposalText(body, p);
        }
      });
    },
  );

  it("US-SOZ-03 US-SOZ-04 ending the friendship withdraws everything at once and deletes nothing", async () => {
    expect((await call(subA, "POST", `/friends/${friendOfAnna}/end`, {})).status).toBe(200);
    expect((await call(subB, "GET", `/friends/${friendOfBen}/shared`)).status).toBe(404);
    expect((await call(subA, "GET", "/sharing")).body.shared).toHaveLength(2);
  });
});

describe("US-SOZ-04 the preview of what friends see of me", () => {
  const preview = (sub: string | null, query = "") => call(sub, "GET", `/sharing/preview${query}`);
  const ids = (r: Response) => (r.body.specimens as { id: string }[]).map((x) => x.id);
  it("US-SOZ-04 PV-10 without a token: 401", async () => {
    expect((await preview(null)).status).toBe(401);
  });

  it("US-QG-05 QG-D2 US-SOZ-04 PV-2 the preview carries the whitelisted fields of a shared specimen, the repot day apart, and nothing else", async () => {
    const r = await preview(subA);
    expect(r.status).toBe(200);
    expect(r.body.everythingPrivate).toBe(false);
    expectExactKeys(
      r.body,
      { everythingPrivate: true, specimens: [SHARED_SPECIMEN] },
      "GET /sharing/preview",
    );
  });

  it("US-SOZ-04 PV-3 a marker never shows and the species of a private proposal is unknown, as for a friend", async () => {
    const marked = (await preview(subA)).body.specimens.find(
      (s: { id: string }) => s.id === annaMarked,
    );
    expect(marked.name).toBe("Freundespflanze");
    const unknown = await proposalSpecimen();
    await call(subA, "PUT", `/sharing/specimens/${unknown.id}`, { share: "friends" });
    const shown = (await preview(subA)).body.specimens.find(
      (s: { id: string }) => s.id === unknown.id,
    );
    // The name is the fixed text, not the stored name (FR-BES-11).
    expect(shown).toMatchObject({ speciesLatin: null, speciesGerman: null, name: UNKNOWN_SPECIES });
    expectNoProposalText((await preview(subA)).body, unknown);
  });

  it("US-SOZ-04 PV-4 a private and an archived specimen are left out, and a shared one that is archived leaves with the next read", async () => {
    const { id: priv } = await proposalSpecimen();
    const { id: gone } = await proposalSpecimen();
    await call(subA, "PUT", `/sharing/specimens/${gone}`, { share: "friends" });
    expect(ids(await preview(subA))).toContain(gone);
    expect(ids(await preview(subA))).not.toContain(priv);
    const archived = await call(subA, "POST", `/specimens/${gone}/archive`, {
      timeZone: "Europe/Berlin",
      reason: "abgegeben",
    });
    expect(archived.status).toBe(200);
    expect(ids(await preview(subA))).not.toContain(gone);
  });

  it("US-SOZ-04 PV-9 without a friend the preview shows what a friend would see: the friendship is ended, the shares stay", async () => {
    expect((await call(subB, "GET", `/friends/${friendOfBen}/shared`)).status).toBe(404);
    expect((await call(subA, "GET", "/friends")).body.friends).toEqual([]);
    expect((await preview(subA)).body.specimens.length).toBeGreaterThan(0);
  });

  it("US-SOZ-04 PV-5 'Everything private' shows its own state with no specimen and keeps the shares", async () => {
    const profile = (await call(subA, "GET", "/account/profile")).body;
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: true });
    expect((await preview(subA)).body).toEqual({ everythingPrivate: true, specimens: [] });
    expect((await call(subA, "GET", "/sharing")).body.shared.length).toBeGreaterThan(0);
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: false });
    expect((await preview(subA)).body.everythingPrivate).toBe(false);
    expect(ids(await preview(subA)).length).toBeGreaterThan(0);
  });

  it("US-SOZ-04 PV-6 PV-10 nothing shared is an empty list, and the preview reads only the caller's account (P-04)", async () => {
    expect(await preview(subC)).toMatchObject({
      status: 200,
      body: { everythingPrivate: false, specimens: [] },
    });
    const annaId = (await call(subA, "GET", "/account")).body.id as string;
    expect((await preview(subC, `?account=${annaId}&ownerId=${annaId}`)).body.specimens).toEqual(
      [],
    );
  });
});

// US-SOZ-14 SP-2: the photo switch is its own route, so it cannot share a withdrawn plant again (the route of the share
// would). The plants are proposals of their own species, so the counts of the bulk tests above stay as they are.
describe("US-SOZ-14 the photo switch of a shared plant", () => {
  const photo = (sub: string | null, id: string, payload: unknown) =>
    call(sub, "PUT", `/sharing/specimens/${id}/photos`, payload);
  const sharedIds = async () =>
    (
      (await call(subA, "GET", "/sharing")).body.shared as { specimenId: string; photos: boolean }[]
    ).map((r) => r.specimenId);
  let kept: Proposal;
  let withdrawn: Proposal;
  beforeAll(async () => {
    kept = await proposalSpecimen();
    withdrawn = await proposalSpecimen();
    setupReply(
      "the share of the kept plant",
      await call(subA, "PUT", `/sharing/specimens/${kept.id}`, { share: "friends" }),
      200,
    );
    setupReply(
      "the share of the withdrawn plant",
      await call(subA, "PUT", `/sharing/specimens/${withdrawn.id}`, { share: "friends" }),
      200,
    );
    setupReply(
      "the withdrawal of the withdrawn plant",
      await call(subA, "PUT", `/sharing/specimens/${withdrawn.id}`, { share: "private" }),
      200,
    );
  });
  afterAll(async () => {
    await call(subA, "PUT", `/sharing/specimens/${kept.id}`, { share: "private" });
  });

  it("US-SOZ-14 SP-2 without a token: 401", async () => {
    expect((await photo(null, kept.id, { photos: true })).status).toBe(401);
  });

  it("US-SOZ-14 SP-2 switching the photo on for a shared plant answers the share and the photo, and the share stays", async () => {
    expect(await photo(subA, kept.id, { photos: true })).toMatchObject({
      status: 200,
      body: { share: "friends", photos: true },
    });
    expect((await call(subA, "GET", "/sharing")).body.shared).toContainEqual({
      specimenId: kept.id,
      photos: true,
    });
    const preview = (await call(subA, "GET", "/sharing/preview")).body.specimens as {
      id: string;
      photoShared: boolean;
    }[];
    expect(preview.find((s) => s.id === kept.id)?.photoShared).toBe(true);
  });

  it("US-SOZ-14 SP-2 switching the photo off again keeps the plant shared", async () => {
    expect(await photo(subA, kept.id, { photos: false })).toMatchObject({
      status: 200,
      body: { share: "friends", photos: false },
    });
    expect(await sharedIds()).toContain(kept.id);
    expect((await call(subA, "GET", "/sharing")).body.shared).toContainEqual({
      specimenId: kept.id,
      photos: false,
    });
  });

  it("US-SOZ-14 SP-2 a stale tab after a withdrawal: 409 sharing.not_shared, nothing is shared again", async () => {
    const r = await photo(subA, withdrawn.id, { photos: true });
    expect(r).toMatchObject({ status: 409, body: { error: { code: "sharing.not_shared" } } });
    expect(typeof r.body.error.text).toBe("string");
    expect(await sharedIds()).not.toContain(withdrawn.id);
  });

  it("US-SOZ-14 SP-2 a foreign or unknown plant: 404 specimen.not_found, and nothing of its keeper changes (P-04)", async () => {
    expect(await photo(subB, kept.id, { photos: false })).toMatchObject({
      status: 404,
      body: { error: { code: "specimen.not_found" } },
    });
    expect(await photo(subA, randomUUID(), { photos: true })).toMatchObject({
      status: 404,
      body: { error: { code: "specimen.not_found" } },
    });
    expect((await call(subA, "GET", "/sharing")).body.shared).toContainEqual({
      specimenId: kept.id,
      photos: false,
    });
  });

  it("US-SOZ-14 SP-2 bad input: 400 input.invalid, nothing is written", async () => {
    for (const payload of [{}, { photos: "yes" }, { photos: null }])
      expect((await photo(subA, kept.id, payload)).status).toBe(400);
    expect((await call(subA, "GET", "/sharing")).body.shared).toContainEqual({
      specimenId: kept.id,
      photos: false,
    });
  });

  it("US-SOZ-14 SP-2 an archived plant: the photo cannot be switched on (409 specimen.archived)", async () => {
    const archived = await proposalSpecimen();
    setupReply(
      "the share of the archived plant",
      await call(subA, "PUT", `/sharing/specimens/${archived.id}`, { share: "friends" }),
      200,
    );
    setupReply(
      "the archiving of the plant",
      await call(subA, "POST", `/specimens/${archived.id}/archive`, {
        timeZone: "Europe/Berlin",
        reason: "abgegeben",
      }),
      200,
    );
    expect(await photo(subA, archived.id, { photos: true })).toMatchObject({
      status: 409,
      body: { error: { code: "specimen.archived" } },
    });
  });
});
