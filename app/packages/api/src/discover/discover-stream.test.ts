import { randomUUID } from "node:crypto";
import { holdTaxonLock, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";

// US-ENT-12: the continuous stack of the day through the API (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: shared taxon rows and cleanup (QG-D1)
const suffix = randomUUID()
  .replace(/[^a-z]/g, "")
  .slice(0, 8);
const genus = `Stackus${suffix}`;
// Twenty species: a deck holds ten, so the first deck is full and the stream's second deck holds later cards.
const names = Array.from({ length: 20 }, (_, i) => `${genus} art${i + 1}`);
const keeper = `ent12-keeper-${randomUUID()}`;
const other = `ent12-other-${randomUUID()}`;
const verifier = async (token: string) =>
  token.startsWith("valid:")
    ? { sub: token.slice(6), email: "x@example.test", name: "T", email_verified: true }
    : null;
let app: ReturnType<typeof createApp>;
// `taxon` is one shared table; the lock keeps a parallel taxonomy build away while these rows exist (see discover.test.ts).
let releaseTaxa: (() => Promise<void>) | undefined;

type Page = {
  suggestions: { species: string }[];
  empty: unknown;
  zoneFilter: unknown;
  nextCursor: string | null;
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
  releaseTaxa = await holdTaxonLock(admin);
  await migrate(pool);
  app = createApp({ reviewer: verifier, pool });
  for (const latinName of names)
    await admin.query(
      `insert into taxon (latin_name, status, accepted_name, genus, family, catalog_fingerprint, built_at)
       values ($1, 'resolved', $1, $2, 'Testaceae', 'ent12', now())`,
      [latinName, genus],
    );
});
afterAll(async () => {
  try {
    await admin.query("delete from taxon where genus = $1", [genus]);
    await admin.query(
      "delete from wish where account_id in (select id from account where subject = any($1))",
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
  it("US-ENT-12 answers 400 input.invalid naming deck with limit or cursor, and naming limit or cursor when they are not valid", async () => {
    const cases: [string, string][] = [
      ["deck=1&limit=3", "deck"],
      ["deck=2&cursor=2026-12-23.-.1", "deck"],
      ["limit=0", "limit"],
      ["limit=11", "limit"],
      ["limit=x", "limit"],
      ["cursor=not-a-cursor", "cursor"],
    ];
    for (const [query, field] of cases) {
      const res = await get(keeper, query);
      expect(res.status).toBe(400);
      const body = (await res.json()) as Failure;
      expect(body.error.code).toBe("input.invalid");
      expect(body.error.details[0]?.field).toBe(field);
    }
  });

  it("US-ENT-12 keeps the deck mode as it was: without limit or cursor the answer has no nextCursor", async () => {
    const body = (await (await get(keeper, "deck=1")).json()) as Record<string, unknown>;
    expect(body.deck).toBe(1);
    expect(body).not.toHaveProperty("nextCursor");
  });

  it("US-ENT-12 the first 10 cards of the stream equal the first deck of the day, and a page holds limit cards", async () => {
    const deck = await page(keeper, "deck=1");
    const head = await page(keeper, "limit=10");
    expect(speciesOf(deck)).toHaveLength(10);
    expect(speciesOf(head)).toEqual(speciesOf(deck));
    const three = await page(keeper, "limit=3");
    expect(three.suggestions).toHaveLength(3);
    expect(three.nextCursor).toMatch(/^\d{4}-\d{2}-\d{2}\.-\.3$/);
  });

  it("US-ENT-12 a page after the cursor gives the next cards, and a cursor of another day starts again at the first card", async () => {
    const first = await page(keeper, "limit=3");
    const next = await page(keeper, `limit=3&cursor=${first.nextCursor}`);
    const repeated = speciesOf(first).filter((s) => speciesOf(next).includes(s));
    expect(repeated).toEqual([]);
    const yesterday = await page(keeper, "limit=3&cursor=2000-01-01.-.4");
    expect(speciesOf(yesterday)).toEqual(speciesOf(first));
  });

  it("US-ENT-12 a cursor of another zone starts the zone stack at its first card", async () => {
    const zoned = await page(keeper, "zone=3&limit=3");
    expect(zoned.zoneFilter).not.toBeNull();
    const otherZone = await page(keeper, "zone=3&limit=3&cursor=2000-01-01.2.1");
    expect(speciesOf(otherZone)).toEqual(speciesOf(zoned));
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

  it("US-ENT-12 discover.decide accepts a card of a later block, and the stack leaves it out once it is decided today", async () => {
    const head = await page(keeper, "limit=10");
    expect(head.nextCursor).not.toBeNull();
    const later = await page(keeper, `limit=1&cursor=${head.nextCursor}`);
    const card = later.suggestions[0]?.species;
    expect(card).toBeDefined();
    const res = await decideAs(keeper, { species: card, decision: "yes" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ decision: "yes", saved: true });
    expect(speciesOf(await page(keeper, "limit=10"))).not.toContain(card);
  });
});
