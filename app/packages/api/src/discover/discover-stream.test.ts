import { randomUUID } from "node:crypto";
import { holdTaxonLock, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";

// US-ENT-12: the continuous stack through the API (real PostgreSQL, `make db-up`). The stack draws its cards from the
// account state, so the tests check its rules (held cards, decisions, postponements, the end) and not one fixed order.
let pool: Pool;
let admin: Pool; // superuser fixture pool: shared taxon rows and cleanup (QG-D1)
const suffix = randomUUID()
  .replace(/[^a-z]/g, "")
  .slice(0, 8);
const genus = `Stackus${suffix}`;
// Twenty species of one genus: a page holds a few of them, and the walk below decides every one of them.
const names = Array.from({ length: 20 }, (_, i) => `${genus} art${i + 1}`);
const keeper = `ent12-keeper-${randomUUID()}`;
const other = `ent12-other-${randomUUID()}`;
// The walk decides every candidate of the catalog; the bound only stops a broken draw from looping forever.
const WALK_ROUNDS_MAX = 500;
const HOLD_MAX = 30;
const verifier = async (token: string) =>
  token.startsWith("valid:")
    ? { sub: token.slice(6), email: "x@example.test", name: "T", email_verified: true }
    : null;
let app: ReturnType<typeof createApp>;
// The walk and the comparisons read the whole open catalog, so this file takes the taxon lock exclusively: a parallel
// file that seeds or deletes its own taxa would change the stack between two reads (see `holdTaxonLock`). The hook may
// wait for the other database files to finish.
const TAXON_LOCK_WAIT_MS = 300_000;
let releaseTaxa: (() => Promise<void>) | undefined;

type Page = {
  suggestions: { species: string }[];
  empty: { reason: string } | null;
  zoneFilter: unknown;
  more: boolean;
};
type Failure = { error: { code: string; details: { field: string; code: string }[] } };

const TIME_ZONE = "timeZone=Europe%2FBerlin";
const get = (sub: string | null, query: string) =>
  app.request(`/discover/suggestions?${TIME_ZONE}&${query}`, {
    headers: sub ? { authorization: `Bearer valid:${sub}` } : {},
  });
const page = async (sub: string, query: string) => (await get(sub, query)).json() as Promise<Page>;
const speciesOf = (body: { suggestions: { species: string }[] }) =>
  body.suggestions.map((s) => s.species);
// One `hold` parameter per held card, in stack order (US-ENT-12).
const holdQuery = (held: readonly string[]) =>
  held.map((name) => `hold=${encodeURIComponent(name)}`).join("&");
const decideAs = (sub: string, input: Record<string, unknown>) =>
  app.request("/discover/decisions", {
    method: "POST",
    headers: {
      authorization: `Bearer valid:${sub}`,
      "content-type": "application/json",
      "idempotency-key": randomUUID(),
    },
    body: JSON.stringify({ timeZone: "Europe/Berlin", ...input }),
  });

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin, "exclusive");
  await migrate(pool);
  app = createApp({ reviewer: verifier, pool });
  for (const latinName of names)
    await admin.query(
      `insert into taxon (latin_name, status, accepted_name, genus, family, catalog_fingerprint, built_at)
       values ($1, 'resolved', $1, $2, 'Testaceae', 'ent12', now())`,
      [latinName, genus],
    );
}, TAXON_LOCK_WAIT_MS);
afterAll(async () => {
  try {
    await admin.query("delete from taxon where genus = $1", [genus]);
    await admin.query(
      "delete from wish where account_id in (select id from account where subject = any($1))",
      [[keeper, other]],
    );
    await admin.query(
      "delete from discover_postponement where account_id in (select id from account where subject = any($1))",
      [[keeper, other]],
    );
    await admin.query("delete from account where subject = any($1)", [[keeper, other]]);
  } finally {
    await releaseTaxa?.();
    await pool.end();
    await admin.end();
  }
});

describe("US-ENT-12 the continuous stack through the API", () => {
  it("US-ENT-12 answers 400 input.invalid naming deck with limit or hold, and naming limit or hold when they are not valid", async () => {
    const cases: [string, string][] = [
      ["deck=1&limit=3", "deck"],
      [`deck=2&${holdQuery([names[0] ?? ""])}`, "deck"],
      ["limit=0", "limit"],
      ["limit=11", "limit"],
      ["limit=x", "limit"],
      [
        `limit=3&${holdQuery(Array.from({ length: HOLD_MAX + 1 }, (_, i) => `Stackus art${i}`))}`,
        "hold",
      ],
      ["limit=3&hold=", "hold"],
      [`limit=3&hold=${"x".repeat(201)}`, "hold"],
    ];
    for (const [query, field] of cases) {
      const res = await get(keeper, query);
      expect(res.status).toBe(400);
      const body = (await res.json()) as Failure;
      expect(body.error.code).toBe("input.invalid");
      expect(body.error.details[0]?.field).toBe(field);
    }
  });

  it("US-ENT-12 keeps the deck mode as it was: without limit or hold the answer has no more", async () => {
    const body = (await (await get(keeper, "deck=1")).json()) as Record<string, unknown>;
    expect(body.deck).toBe(1);
    expect(body).not.toHaveProperty("more");
  });

  it("US-ENT-12 a page holds limit cards, more is true while candidates remain, and no card twice in one page", async () => {
    const first = await page(keeper, "limit=3");
    expect(first.suggestions).toHaveLength(3);
    expect(first.more).toBe(true);
    expect(new Set(speciesOf(first)).size).toBe(3);
  });

  it("US-ENT-12 the held cards are not handed out again: a page with hold leaves every held card out", async () => {
    const head = await page(keeper, "limit=10");
    expect(head.suggestions).toHaveLength(10);
    const next = await page(keeper, `limit=10&${holdQuery(speciesOf(head))}`);
    expect(speciesOf(next).filter((s) => speciesOf(head).includes(s))).toEqual([]);
    expect(next.suggestions).toHaveLength(10);
  });

  it("US-ENT-12 the same account, hold and limit give the same cards in the same order on every read (FR-ENT-05)", async () => {
    const query = `limit=5&${holdQuery(names.slice(0, 2))}`;
    const once = await page(keeper, query);
    const again = await page(keeper, query);
    expect(speciesOf(again)).toEqual(speciesOf(once));
  });

  it("US-ENT-12 a Yes leaves the card out of the next read at once, and discover.decide accepts a card of the stack", async () => {
    const head = await page(keeper, "limit=10");
    const card = head.suggestions[0]?.species;
    expect(card).toBeDefined();
    const res = await decideAs(keeper, { species: card, decision: "yes" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decision: "yes", saved: true });
    expect(speciesOf(await page(keeper, "limit=10"))).not.toContain(card);
  });

  it("US-ENT-12 a Later keeps the card a candidate: the same card is accepted again and nothing is refused", async () => {
    const head = await page(keeper, "limit=10");
    const card = head.suggestions[0]?.species;
    expect(card).toBeDefined();
    for (let i = 0; i < 2; i++) {
      const res = await decideAs(keeper, { species: card, decision: "later" });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ decision: "later", saved: true });
    }
  });

  it("US-ENT-12 a zone filter applies to the stream, and its answer names the zone filter", async () => {
    const zoned = await page(keeper, "zone=3&limit=3");
    expect(zoned.zoneFilter).not.toBeNull();
    expect(zoned.suggestions.length).toBeLessThanOrEqual(3);
  });

  it("US-ENT-12 two accounts: a wish of one account leaves its stack and does not change the stack of the other", async () => {
    const before = await page(keeper, "limit=10");
    const made = await app.request("/wishes", {
      method: "POST",
      headers: {
        authorization: `Bearer valid:${other}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify({ name: names[0] }),
    });
    expect(made.status).toBe(201);
    expect(speciesOf(await page(other, "limit=10"))).not.toContain(names[0]);
    expect(speciesOf(await page(keeper, "limit=10"))).toEqual(speciesOf(before));
  });

  it("US-ENT-12 the stack ends with all_decided: every candidate is dealt, a Later puts a card off once, and each Yes or No decides it once", async () => {
    // A card is put off (Später) at its first appearance and decided Yes or No at its next one, alternately.
    const seen = new Set<string>();
    const decidedOnce = new Map<string, number>();
    let turn = 0;
    for (let round = 0; round < WALK_ROUNDS_MAX; round++) {
      const current = await page(keeper, "limit=10");
      if (current.suggestions.length === 0) break;
      for (const { species } of current.suggestions) {
        const decision = seen.has(species) ? (turn++ % 2 === 0 ? "yes" : "no") : "later";
        if (decision === "later") seen.add(species);
        else decidedOnce.set(species, (decidedOnce.get(species) ?? 0) + 1);
        const res = await decideAs(keeper, { species, decision });
        // The answer names the refusal, so a failing walk shows its reason.
        expect(res.status, `${species} ${decision}: ${await res.clone().text()}`).toBe(200);
      }
    }
    const last = await page(keeper, "limit=10");
    expect(last.suggestions).toEqual([]);
    expect(last.more).toBe(false);
    expect(last.empty?.reason).toBe("all_decided");
    // The walk decides each card at most once; a card decided before the walk (the Yes test above) is not dealt again.
    for (const name of names) expect(decidedOnce.get(name) ?? 0).toBeLessThanOrEqual(1);
  });
});
