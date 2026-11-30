import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UNKNOWN_SPECIES_NAME } from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool, holdTaxonLock } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-SOZ-04, US-SOZ-09, owner decision d-200, issue 2717 (P-05, FR-BES-11): an offer or a counter-offer shows the OTHER keeper
// only the species name. Every output that carries a swap (the list, the history, the card with its provenance, the feed)
// is read for both keepers after a request, an acceptance and a handover; none of them holds a stored specimen name, a
// marker or the name of a private proposal of the other keeper. Real PostgreSQL, through the API.
let pool: Pool;
let admin: Pool;
let releaseTaxa: (() => Promise<void>) | undefined;
const [subA, subB, subOp] = [0, 1, 2].map(() => `soz4-${randomUUID()}`) as [string, string, string];
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: `Name ${sub.slice(-4)}`, email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Res = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string,
  method: string,
  path: string,
  body?: unknown,
  key: string = randomUUID(),
): Promise<Res> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer valid:${sub}`,
  };
  if (method !== "GET") headers["idempotency-key"] = key;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}

const tag = randomUUID()
  .replace(/[0-9-]/g, "x")
  .slice(0, 8);
interface Names {
  readonly id: string;
  readonly latin: string;
  readonly german: string;
}
/** A species proposed by `sub` (a private proposal until a reviewer approves it). */
async function propose(sub: string, label: string): Promise<Names> {
  const latin = `Namentest${label}${tag} novus`;
  const german = `Namensart ${label} ${tag}`;
  const made = await call(sub, "POST", "/species", {
    latinName: latin,
    germanName: german,
    difficulty: 2,
    standardLevel: 2,
    lightDemandLux: 15000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
    source: "RHS",
  });
  if (made.status !== 201) throw new Error(`species failed: ${JSON.stringify(made)}`);
  return { id: made.body.id as string, latin, german };
}
async function approve(species: Names) {
  const entries = (await call(subOp, "GET", "/review")).body.entries as {
    species: { id: string } | null;
    reviewCase: { id: string };
  }[];
  const entry = entries.find((e) => e.species?.id === species.id);
  await call(subOp, "POST", `/review/${entry?.reviewCase.id}/decide`, { status: "reviewed" });
}
/** A specimen with a marker and its stored name (the species name and the marker, DM-BES-03). */
async function specimen(sub: string, species: Names, marker: string) {
  const id = (
    await call(sub, "POST", "/specimens", {
      timeZone: "Europe/Berlin",
      speciesId: species.id,
      marker,
    })
  ).body.id as string;
  const listed = (await call(sub, "GET", "/specimens")).body.specimens as {
    id: string;
    name: string;
  }[];
  return { id, marker, name: listed.find((s) => s.id === id)?.name as string };
}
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
/** A request of B for an offer of A, answered by A; with `confirm`, both confirmed the handover. */
async function swap(
  offered: { id: string },
  counter: { id: string },
  type: "cutting" | "plant",
  confirm: boolean,
) {
  await call(subA, "PUT", `/sharing/specimens/${offered.id}`, { share: "friends" });
  await call(subB, "PUT", `/sharing/specimens/${counter.id}`, { share: "friends" });
  const made = await call(subA, "POST", "/offers", { specimenId: offered.id, type, mode: "swap" });
  if (made.status !== 201) throw new Error(`offer failed: ${JSON.stringify(made)}`);
  const offerId = made.body.id as string;
  const requested = await call(subB, "POST", `/offers/${offerId}/request`, {
    counterSpecimenId: counter.id,
  });
  if (requested.status !== 201) throw new Error(`request failed: ${JSON.stringify(requested)}`);
  const swapId = requested.body.swapId as string;
  await call(subA, "POST", `/swaps/${swapId}/answer`, { action: "accept" });
  if (confirm)
    for (const [sub, marker] of [
      [subA, undefined],
      [subB, `Neu${tag}`],
    ] as const) {
      const done = await call(sub, "POST", `/swaps/${swapId}/handover`, {
        timeZone: "Europe/Berlin",
        ...(marker ? { marker } : {}),
      });
      if (done.status !== 200) throw new Error(`handover failed: ${JSON.stringify(done)}`);
    }
  return swapId;
}
/** Every output of the swap module and its consumers that carries a swap, as the keeper's own account reads it. */
async function outputs(sub: string) {
  const zone = "timeZone=Europe%2FBerlin";
  const [list, history, cards, feed] = await Promise.all([
    call(sub, "GET", "/swaps"),
    call(sub, "GET", "/swaps/history"),
    call(sub, "GET", `/specimens/cards?${zone}`),
    call(sub, "GET", `/feed?${zone}&days=365`),
  ]);
  for (const r of [list, history, cards, feed]) expect(r.status).toBe(200);
  return { list: list.body, history: history.body, cards: cards.body, feed: feed.body };
}
/** The fields of one side of a swap that these tests read (GET /swaps). */
interface SwapSideBody {
  readonly swapId: string;
  readonly otherName: string | null;
  readonly specimenName: string | null;
}
const sideOf = (list: { received: SwapSideBody[]; sent: SwapSideBody[] }, swapId: string) =>
  [...list.received, ...list.sent].find((s) => s.swapId === swapId) as SwapSideBody;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin);
  await migrate(pool);
  app = createApp({ reviewer, pool });
  for (const sub of [subA, subB, subOp]) await call(sub, "GET", "/account");
  await admin.query(
    "insert into account_role (account, role) select id, 'operator' from account where subject = $1",
    [subOp],
  );
  await befriend(subA, subB);
}, 120_000);
afterAll(async () => {
  const accounts = "select id from account where subject = any($1)";
  const subs = [[subA, subB, subOp]];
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

describe("US-SOZ-04 US-SOZ-09 the outputs of a swap show the other keeper only the species name (d-200)", () => {
  it("US-SOZ-04 SN-3 an approved offer and an approved counter-offer, handed over: the list, the history, the card and the feed carry the species name and no stored name or marker of the other keeper", async () => {
    const species = await propose(subA, "pub");
    await approve(species);
    const offered = await specimen(subA, species, `Ast${tag}`);
    const counter = await specimen(subB, species, `Blau${tag}`);
    const swapId = await swap(offered, counter, "cutting", true);
    const [a, b] = [await outputs(subA), await outputs(subB)];
    for (const [out, other] of [
      [a, counter],
      [b, offered],
    ] as const) {
      const side = sideOf(out.list, swapId);
      expect(side).toMatchObject({
        status: "handed_over",
        speciesLatin: species.latin,
        speciesGerman: species.german,
        counterName: species.german,
      });
      expect(
        out.history.entries.find((e: { swapId: string }) => e.swapId === swapId),
      ).toMatchObject({
        status: "handed_over",
        species: species.german,
      });
      expect(out.feed.events.find((e: { type: string }) => e.type === "swapped")).toMatchObject({
        speciesLatin: species.latin,
        speciesGerman: species.german,
      });
      expect(JSON.stringify(out)).not.toContain(other.marker);
      expect(JSON.stringify(out)).not.toContain(other.name);
    }
    // The card of the received specimen names the giver (a display name), nothing of the giver's specimen.
    const received = b.cards.cards.find((c: { provenance: unknown }) => c.provenance);
    expect(received.provenance.from).toBe(sideOf(b.list, swapId).otherName);
  });

  it('US-SOZ-04 SN-3 a private offer and a private counter-offer, accepted: the giver keeps its own species, the recipient sees none, the giver sees "unbekannte Art" as the counter-offer, nobody gets the other\'s stored name, marker or proposal name', async () => {
    const [mineA, mineB] = [await propose(subA, "pria"), await propose(subB, "prib")];
    const offered = await specimen(subA, mineA, `Ast${tag}x`);
    const counter = await specimen(subB, mineB, `Blau${tag}x`);
    const swapId = await swap(offered, counter, "plant", false);
    const [a, b] = [await outputs(subA), await outputs(subB)];
    // d-201: the giver's own card still shows its species ("Art" is not "unbekannt"); the recipient's row has none.
    expect(sideOf(a.list, swapId)).toMatchObject({
      status: "accepted",
      speciesLatin: mineA.latin,
      speciesGerman: mineA.german,
      counterName: UNKNOWN_SPECIES_NAME,
    });
    // The recipient's own card names the species of its own counter-offer, without the marker.
    expect(sideOf(b.list, swapId)).toMatchObject({
      status: "accepted",
      speciesLatin: null,
      speciesGerman: null,
      counterName: mineB.german,
    });
    // The own specimen name stays on the giver's own row (a plant to be handed over, US-SOZ-11); it is not the other's.
    expect(sideOf(a.list, swapId).specimenName).toBe(offered.name);
    expect(sideOf(b.list, swapId).specimenName).toBeNull();
    for (const secret of [mineA.latin, mineA.german, offered.name, offered.marker])
      expect(JSON.stringify(b)).not.toContain(secret);
    for (const secret of [mineB.latin, mineB.german, counter.name, counter.marker])
      expect(JSON.stringify(a)).not.toContain(secret);
    // No stored marker in the swap output of either keeper, not even the own one.
    expect(JSON.stringify([a.list, b.list])).not.toContain(counter.marker);
  });
});
