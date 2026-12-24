import { randomUUID } from "node:crypto";
import {
  holdTaxonLock,
  migrate,
  openFixturePool,
  openOwnerPool,
  PostponementsPostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";

// US-ENT-04 with US-ENT-12: a Later stores one postponement, a Yes or No takes the card out of the deck, and taking the
// answer back lets the postponement apply again; a repeated request with the same Idempotency-Key counts once (real
// PostgreSQL, `make db-up`). The species below are seeded for this file only.
let pool: Pool;
let admin: Pool; // superuser fixture pool: shared taxon rows and cleanup (QG-D1)
let postponements: PostponementsPostgres;
const suffix = randomUUID()
  .replace(/[^a-z]/g, "")
  .slice(0, 8);
const genus = `Spaetus${suffix}`;
const yesCard = `${genus} ja`;
const noCard = `${genus} nein`;
const repeated = `${genus} wiederholt`;
const keeper = `ent12-postpone-${randomUUID()}`;
const verifier = async (token: string) =>
  token.startsWith("valid:")
    ? { sub: token.slice(6), email: "x@example.test", name: "T", email_verified: true }
    : null;
let app: ReturnType<typeof createApp>;
// The deck is read in full and compared, so this file takes the taxon lock exclusively (see `holdTaxonLock`).
const TAXON_LOCK_WAIT_MS = 300_000;
let releaseTaxa: (() => Promise<void>) | undefined;

const call = (path: string, body: unknown, key: string = randomUUID()) =>
  app.request(path, {
    method: "POST",
    headers: {
      authorization: `Bearer valid:${keeper}`,
      "content-type": "application/json",
      "idempotency-key": key,
    },
    body: JSON.stringify(body),
  });
const decide = (species: string, decision: string, key?: string) =>
  call("/discover/decisions", { species, decision, timeZone: "Europe/Berlin" }, key);
const undo = (species: string) => call("/discover/decisions/undo", { species });

/** Every card of the keeper's deck, read deck by deck until one comes back empty. */
async function offered(): Promise<string[]> {
  const all: string[] = [];
  for (let deck = 1; ; deck++) {
    const r = await app.request(`/discover/suggestions?timeZone=Europe%2FBerlin&deck=${deck}`, {
      headers: { authorization: `Bearer valid:${keeper}` },
    });
    const page = (await r.json()) as { suggestions: { species: string }[] };
    if (page.suggestions.length === 0) return all;
    all.push(...page.suggestions.map((s) => s.species));
  }
}

/** The keeper's postponement of one species, as the stack reads it (US-ENT-12). */
async function postponement(species: string) {
  const id = (
    await admin.query<{ id: string }>("select id from account where subject = $1", [keeper])
  ).rows[0]?.id;
  if (!id) throw new Error("the keeper has no account");
  return (await postponements.postponed(id)).find((p) => p.name === species);
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  postponements = new PostponementsPostgres(pool);
  releaseTaxa = await holdTaxonLock(admin, "exclusive");
  await migrate(pool);
  app = createApp({ reviewer: verifier, pool });
  for (const latinName of [yesCard, noCard, repeated])
    await admin.query(
      `insert into taxon (latin_name, status, accepted_name, genus, family, catalog_fingerprint, built_at)
       values ($1, 'resolved', $1, $2, 'Testaceae', 'ent12post', now())`,
      [latinName, genus],
    );
  const account = await app.request("/account", {
    headers: { authorization: `Bearer valid:${keeper}` },
  });
  expect(account.status).toBe(200);
}, TAXON_LOCK_WAIT_MS);

afterAll(async () => {
  try {
    await admin.query("delete from taxon where genus = $1", [genus]);
    await admin.query(
      "delete from wish where account_id in (select id from account where subject = $1)",
      [keeper],
    );
    await admin.query(
      "delete from discover_postponement where account_id in (select id from account where subject = $1)",
      [keeper],
    );
    await admin.query("delete from account where subject = $1", [keeper]);
  } finally {
    await releaseTaxa?.();
    await pool.end();
    await admin.end();
  }
});

describe("US-ENT-04 a postponed species and the take-back of its answer (US-ENT-12)", () => {
  it("US-ENT-04 after Rückgängig of a Yes the postponement applies again: the card is back and counts as before", async () => {
    expect((await decide(yesCard, "later")).status).toBe(200);
    expect(await postponement(yesCard)).toMatchObject({ times: 1, since: 0 });
    expect((await decide(yesCard, "yes")).status).toBe(200);
    expect(await offered()).not.toContain(yesCard);
    expect(await (await undo(yesCard)).json()).toEqual({ undone: true });
    expect(await offered()).toContain(yesCard);
    expect(await postponement(yesCard)).toMatchObject({ times: 1, since: 0 });
  });

  it("US-ENT-04 after Rückgängig of a No the postponement applies again: the card is back and counts as before", async () => {
    expect((await decide(noCard, "later")).status).toBe(200);
    expect(await postponement(noCard)).toMatchObject({ times: 1, since: 0 });
    expect((await decide(noCard, "no")).status).toBe(200);
    expect(await offered()).not.toContain(noCard);
    expect(await (await undo(noCard)).json()).toEqual({ undone: true });
    expect(await offered()).toContain(noCard);
    expect(await postponement(noCard)).toMatchObject({ times: 1, since: 0 });
  });

  it("US-ENT-04 a repeated Later with the same Idempotency-Key counts the postponement once; a new key counts again", async () => {
    const key = randomUUID();
    expect((await decide(repeated, "later", key)).status).toBe(200);
    expect((await decide(repeated, "later", key)).status).toBe(200);
    expect(await postponement(repeated)).toMatchObject({ times: 1 });
    expect((await decide(repeated, "later")).status).toBe(200);
    expect(await postponement(repeated)).toMatchObject({ times: 2 });
  });
});
