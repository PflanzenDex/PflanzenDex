import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, openFixturePool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-BES-01: search, view and propose species via the API (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: setup, cleanup and cross-tenant observation (QG-D1)
// Letters only: an epithet contains no digits.
const run = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `art-${randomUUID()}`;
const subB = `art-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
  key: string | null = randomUUID(),
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  if (key) headers["idempotency-key"] = key;
  const res = await app.request(path, {
    method: method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const profile = (name: string, extra: Record<string, unknown> = {}) => ({
  latinName: name,
  difficulty: 2,
  standardLevel: 3,
  lightDemandLux: 40000,
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  successCriteria: "Dichte, flache Rosette.",
  ...extra,
});

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool });
});
afterAll(async () => {
  // Specimens first: the reference to the species is on delete restrict (AB-10).
  await admin.query(
    "delete from specimen where account_id in (select id from account where subject = any($1))",
    [[subA, subB]],
  );
  await admin.query(
    `delete from species where id in (select object_id from review_case
       where account_id in (select id from account where subject = any($1)))`,
    [[subA, subB]],
  );
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await pool.end();
  await admin.end();
});

describe("US-BES-01 sign-in and input", () => {
  it.each([
    ["GET", "/species"],
    ["GET", "/species/00000000-0000-4000-8000-000000000001"],
    ["POST", "/species"],
  ])("%s %s without token: 401", async (method, path) => {
    expect((await call(null, method, path, method === "POST" ? {} : undefined)).status).toBe(401);
  });

  it("without Idempotency-Key: 400 with a stable error code", async () => {
    const r = await call(subA, "POST", "/species", profile("Aloe vera"), null);
    expect(r).toMatchObject({
      status: 400,
      body: { error: { code: "idempotency.key_missing" } },
    });
  });

  it("missing required fields: 400 with all affected fields; difficulty and light need may stay unknown (P-08, #1003)", async () => {
    const r = await call(subA, "POST", "/species", { latinName: "Aloe vera" });
    expect(r.status).toBe(400);
    expect(r.body["error"].details.map((d: { field: string }) => d.field)).toEqual([
      "growthMeasure",
      "etiolationSigns",
      "successCriteria",
    ]);
  });
});

describe("US-BES-01 propose, search and view species", () => {
  const name = `Echeveria ${run}`;

  it("the proposal is 201, carries the status proposal and is visible only to the creator", async () => {
    const fresh = await call(
      subA,
      "POST",
      "/species",
      profile(name, { germanName: `Echeverie ${run}` }),
    );
    expect(fresh).toMatchObject({
      status: 201,
      body: { reviewStatus: "proposal", own: true, dormancyFrom: null, source: null },
    });
    const id = fresh.body["id"];
    expect((await call(subA, "GET", `/species/${id}`)).body).toMatchObject({
      latinName: name,
    });
    const foreign = await call(subB, "GET", `/species/${id}`);
    expect(foreign).toMatchObject({ status: 404, body: { error: { code: "species.not_found" } } });
    const search = (sub: string) =>
      call(sub, "GET", `/species?q=${encodeURIComponent(`echeverie ${run}`)}`);
    expect((await search(subA)).body["species"]).toHaveLength(1);
    expect((await search(subB)).body["species"]).toEqual([]);
  });

  it("duplicate: 409 with reference to the existing species; another user may create their own proposal", async () => {
    const r = await call(subA, "POST", "/species", profile(name.toUpperCase()));
    expect(r).toMatchObject({ status: 409, body: { error: { code: "species.duplicate" } } });
    expect(r.body["error"].data.existing.latinName).toBe(name);
    expect((await call(subB, "POST", "/species", profile(name))).status).toBe(201);
  });

  it("same repeat-guard key: no second entry", async () => {
    const key = randomUUID();
    const input = profile(`Haworthia ${run}`);
    const a = await call(subA, "POST", "/species", input, key);
    const b = await call(subA, "POST", "/species", input, key);
    expect(b.body["id"]).toBe(a.body["id"]);
  });

  it("invalid id: 404 instead of server error", async () => {
    expect((await call(subA, "GET", "/species/no-uuid")).status).toBe(404);
  });

  it("US-POK-09 the read of a species carries the open sources of its fields (issue 1985)", async () => {
    const id = (await call(subA, "POST", "/species", profile(`Gasteria ${run}`))).body["id"];
    await admin.query(
      `insert into catalog_field_provenance
         (species_id, field, version, value, origin, source, link, license, retrieved_on)
       values ($1, 'family_latin', 1, 'Asphodelaceae', 'source', 'gbif', $2, 'CC-BY-4.0', '2026-10-18')`,
      [id, "https://www.gbif.org/species/1"],
    );
    expect((await call(subA, "GET", `/species/${id}`)).body["fieldSources"]).toEqual([
      { field: "family_latin", source: "gbif", link: "https://www.gbif.org/species/1" },
    ]);
  });
});

// The tests of these two blocks propose 50 to 60 species over HTTP one by one; under load that
// takes more than the default 5 s.
describe("FR-BES-24 visible cap of the species search over HTTP", { timeout: 30_000 }, () => {
  // Letters only, one per species: the epithet of the proposal.
  const suffix = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));
  const term = (base: string) => `${base}${run}`;
  const propose = async (sub: string, t: string, count: number) => {
    for (let i = 0; i < count; i++)
      expect((await call(sub, "POST", "/species", profile(`${t}${suffix(i)} sp`))).status).toBe(
        201,
      );
  };

  it("FR-BES-24 51 matches: the answer keeps `species` with 50 hits and adds `more: true`", async () => {
    const t = term("Capmore");
    await propose(subA, t, 51);
    const r = await call(subA, "GET", `/species?q=${t}`);
    expect(r.status).toBe(200);
    expect(r.body["species"]).toHaveLength(50);
    expect(r.body["more"]).toBe(true);
  });

  it("FR-BES-24 exactly 50 matches: 50 hits and `more: false`", async () => {
    const t = term("Capexact");
    await propose(subA, t, 50);
    const r = await call(subA, "GET", `/species?q=${t}`);
    expect(r.body["species"]).toHaveLength(50);
    expect(r.body["more"]).toBe(false);
  });

  it("FR-BES-24 a foreign proposal does not count toward `more` (P-05): the keeper sees no notice", async () => {
    const t = term("Capforeign");
    await propose(subA, t, 50);
    await propose(subB, t, 3);
    const mine = await call(subA, "GET", `/species?q=${t}`);
    expect(mine.body["species"]).toHaveLength(50);
    expect(mine.body["more"]).toBe(false);
    const theirs = await call(subB, "GET", `/species?q=${t}`);
    expect(theirs.body["species"]).toHaveLength(3);
    expect(theirs.body["more"]).toBe(false);
  });
});

describe("FR-BES-24 paged species search and server filters over HTTP", { timeout: 30_000 }, () => {
  const suffix = (i: number) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26));
  const term = (base: string) => `${base}${run}`;
  const propose = async (sub: string, t: string, count: number, extra = {}, from = 0) => {
    const ids: string[] = [];
    for (let i = from; i < from + count; i++) {
      const r = await call(sub, "POST", "/species", profile(`${t}${suffix(i)} sp`, extra));
      expect(r.status).toBe(201);
      ids.push(r.body["id"]);
    }
    return ids;
  };
  const ids = (r: Response) => (r.body["species"] as { id: string }[]).map((s) => s.id);

  it("FR-BES-24 the cursor `next` leads to the second part; the last part has `next: null`", async () => {
    const t = term("Pagea");
    await propose(subA, t, 60);
    const first = await call(subA, "GET", `/species?q=${t}`);
    expect(first.body["species"]).toHaveLength(50);
    expect(first.body["more"]).toBe(true);
    expect(typeof first.body["next"]).toBe("string");
    const second = await call(
      subA,
      "GET",
      `/species?q=${t}&after=${encodeURIComponent(first.body["next"])}`,
    );
    expect(second.status).toBe(200);
    expect(second.body["species"]).toHaveLength(10);
    expect(second.body).toMatchObject({ more: false, next: null });
    expect(new Set([...ids(first), ...ids(second)]).size).toBe(60);
  });

  it("FR-BES-24 the answer of a single part has `next: null` and keeps `more: false`", async () => {
    const t = term("Pageb");
    await propose(subA, t, 3);
    const r = await call(subA, "GET", `/species?q=${t}`);
    expect(r.body).toMatchObject({ more: false, next: null });
  });

  it("FR-BES-24 difficulty runs on the server over all species and counts more over the filtered set", async () => {
    const t = term("Filta");
    await propose(subA, t, 52, { difficulty: 3 });
    await propose(subA, t, 4, { difficulty: 1 }, 52);
    const hard = await call(subA, "GET", `/species?q=${t}&difficulty=3`);
    expect(hard.body["species"]).toHaveLength(50);
    expect(hard.body["more"]).toBe(true);
    const easy = await call(subA, "GET", `/species?q=${t}&difficulty=1`);
    expect(easy.body["species"]).toHaveLength(4);
    expect(easy.body).toMatchObject({ more: false, next: null });
  });

  it("FR-BES-24 own never shows the proposals of another account (P-04, P-05)", async () => {
    const t = term("Filtb");
    const [mine] = await propose(subA, t, 1);
    const [theirs] = await propose(subB, t, 1, {}, 5);
    const forA = await call(subA, "GET", `/species?q=${t}&own=1`);
    expect(ids(forA)).toEqual([mine]);
    const forB = await call(subB, "GET", `/species?q=${t}&own=1`);
    expect(ids(forB)).toEqual([theirs]);
    expect(ids(await call(subB, "GET", `/species?q=${t}`))).toEqual([theirs]);
  });

  it("FR-BES-24 uncaught leaves out the species of the account's own specimens and never reads another account's (P-04)", async () => {
    const t = term("Filtc");
    const [caught, free] = await propose(subA, t, 2);
    const made = await call(subA, "POST", "/specimens", {
      speciesId: caught,
      timeZone: "Europe/Berlin",
    });
    expect(made.status).toBe(201);
    expect(ids(await call(subA, "GET", `/species?q=${t}&uncaught=1`))).toEqual([free]);
    // Another account sees no proposal of A at all, and the specimen of A hides nothing there.
    expect(ids(await call(subB, "GET", `/species?q=${t}&uncaught=1`))).toEqual([]);
  });

  it.each([
    ["difficulty", "difficulty=9"],
    ["difficulty", "difficulty=leicht"],
    ["own", "own=ja"],
    ["uncaught", "uncaught=0"],
    ["after", "after=kaputt"],
    ["after", `after=${encodeURIComponent('{"latinName":"A","id":"nope"}')}`],
  ])(
    "FR-BES-24 a refused %s (%s): 400 species.invalid_query naming the field, nothing is corrected",
    async (field, query) => {
      const r = await call(subA, "GET", `/species?q=aloe&${query}`);
      expect(r.status).toBe(400);
      expect(r.body["error"]).toMatchObject({
        code: "species.invalid_query",
        details: [{ field, code: "species.invalid_query" }],
      });
    },
  );

  it("FR-BES-24 the filters need the sign-in like the search itself", async () => {
    expect((await call(null, "GET", "/species?own=1")).status).toBe(401);
  });
});
