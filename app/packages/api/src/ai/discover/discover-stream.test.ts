import { randomUUID } from "node:crypto";
import { holdTaxonLock, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";

// US-ENT-12: the stack through the AI interface (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
// The stack reads the whole open catalog, so this file takes the taxon lock exclusively (see `holdTaxonLock`); the hook
// may wait for the other database files to finish.
const TAXON_LOCK_WAIT_MS = 300_000;
let releaseTaxa: (() => Promise<void>) | undefined;
const suffix = randomUUID()
  .replace(/[^a-z]/g, "")
  .slice(0, 8);
const genus = `Aistackus${suffix}`;
// Twenty species of one genus: the stack draws a few per page, the tests hold the cards they have read.
const species = Array.from({ length: 20 }, (_, i) => `${genus} art${i + 1}`);
const sub = `ent12-ai-${randomUUID()}`;
// A second account of the same catalog: its decisions must not reach the stack of `sub` (P-04).
const other = `ent12-ai-other-${randomUUID()}`;
const CLIENT = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const web = (subject: string) => `valid:${subject}`;
const ai = (subject: string, scope: string) => `ai|${subject}|${CLIENT}|${scope}`;
let app: ReturnType<typeof createApp>;

// The answer of the client: `page` is one stream page (US-ENT-12), `deck` the deck of the view, `error` a refusal.
type Suggestions = { suggestions: { species: string }[] };
type Body = {
  deck?: Suggestions;
  page?: Suggestions & { more: boolean };
  dataFields?: string[];
  error?: { code: string; details: { field: string }[] };
};
const call = async (token: string, path: string) => {
  const res = await app.request(path, {
    method: "GET",
    headers: { authorization: `Bearer ${token}` },
  });
  return { status: res.status, body: (await res.json()) as Body };
};
const stack = (query: string) =>
  call(ai(sub, "pflanzen:read"), `/mcp/discover/suggestions?timeZone=Europe%2FBerlin&${query}`);
const speciesOf = (body: Body) =>
  (body.page?.suggestions ?? body.deck?.suggestions ?? []).map((s) => s.species);
// One `hold` parameter per card the client holds, in stack order (US-ENT-12).
const holdQuery = (held: readonly string[]) =>
  held.map((name) => `hold=${encodeURIComponent(name)}`).join("&");

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin, "exclusive");
  await migrate(pool);
  app = createApp({
    reviewer: async (t) =>
      t.startsWith("valid:")
        ? { sub: t.slice(6), email: "x@example.test", name: "T", email_verified: true }
        : null,
    pool,
    ai: {
      verifier: async (t) => {
        const [kind, subject, client, scope] = t.split("|");
        return kind === "ai"
          ? {
              sub: subject,
              email: `${subject}@example.test`,
              name: "T",
              email_verified: true,
              azp: client,
              scope: scope?.replace(/\+/g, " "),
            }
          : null;
      },
      resource: "https://pflanzendex.example/mcp",
      issuer: "https://login.example/realms/p",
    },
  });
  for (const latinName of species)
    await admin.query(
      `insert into taxon (latin_name, status, accepted_name, genus, family, catalog_fingerprint, built_at)
       values ($1, 'resolved', $1, $2, 'Aitestaceae', 'ent12', now())`,
      [latinName, genus],
    );
  await call(web(sub), "/account");
}, TAXON_LOCK_WAIT_MS);
afterAll(async () => {
  try {
    await admin.query("delete from taxon where genus = $1", [genus]);
    await admin.query(
      "delete from wish where account_id in (select id from account where subject = any($1))",
      [[sub, other]],
    );
    await admin.query(
      "delete from discover_postponement where account_id in (select id from account where subject = any($1))",
      [[sub, other]],
    );
    await admin.query("delete from account where subject = any($1)", [[sub, other]]);
  } finally {
    await releaseTaxa?.();
    await pool.end();
    await admin.end();
  }
});

describe("US-ENT-12 the stack through the AI client", () => {
  it("US-ENT-12 the client reads one page with limit, and the page after it holds the cards it has read, so no species comes twice", async () => {
    const first = await stack("limit=2");
    expect(first.status).toBe(200);
    expect(speciesOf(first.body)).toHaveLength(2);
    expect(first.body.page?.more).toBe(true);
    const next = await stack(`limit=2&${holdQuery(speciesOf(first.body))}`);
    expect(next.status).toBe(200);
    expect(speciesOf(next.body)).toHaveLength(2);
    expect(speciesOf(next.body).filter((s) => speciesOf(first.body).includes(s))).toEqual([]);
  });

  it("US-ENT-12 answers 400 input.invalid naming the field for deck, limit, hold and zone that do not fit the stack", async () => {
    const cases: [string, string][] = [
      ["deck=1&limit=2", "deck"],
      ["deck=1&hold=Aistackus", "deck"],
      ["limit=0", "limit"],
      ["limit=2&hold=", "hold"],
      ["limit=2&zone=1", "zone"],
    ];
    for (const [query, field] of cases) {
      const res = await stack(query);
      expect(res.status).toBe(400);
      expect(res.body.error?.code).toBe("input.invalid");
      expect(res.body.error?.details[0]?.field).toBe(field);
    }
  });

  it("US-ENT-12 a web token cannot read the client's stack, and the deck of the client answers as before, with no more", async () => {
    expect(
      (await call(web(sub), "/mcp/discover/suggestions?timeZone=Europe%2FBerlin&limit=2")).status,
    ).toBe(401);
    const deck = await call(
      ai(sub, "pflanzen:read"),
      "/mcp/discover/suggestions?timeZone=Europe%2FBerlin&deck=1",
    );
    expect(deck.status).toBe(200);
    expect(speciesOf(deck.body)).toHaveLength(10);
    expect(deck.body.page).toBeUndefined();
    const head = await stack("limit=10");
    expect(speciesOf(head.body)).toHaveLength(10);
  });

  it("US-ENT-12 a decision of another account leaves the keeper's stack where it was, and the other account's stack without the decision (P-04)", async () => {
    // The other account reads its own stack over the web path, decides its first card, and the keeper's stack is unchanged.
    const webStack = async (subject: string) => {
      const res = await app.request("/discover/suggestions?timeZone=Europe%2FBerlin&limit=10", {
        headers: { authorization: `Bearer ${web(subject)}` },
      });
      return ((await res.json()) as Suggestions).suggestions.map((s) => s.species);
    };
    const before = await stack("limit=10");
    await call(web(other), "/account");
    const [pick] = await webStack(other);
    const decided = await app.request("/discover/decisions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${web(other)}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify({ species: pick, decision: "yes", timeZone: "Europe/Berlin" }),
    });
    expect(decided.status).toBe(200);
    expect(speciesOf((await stack("limit=10")).body)).toEqual(speciesOf(before.body));
    expect(await webStack(other)).not.toContain(pick);
  });
});
