import { randomUUID } from "node:crypto";
import {
  createFileDatabase,
  migrate,
  openPool,
  ReviewPostgres,
  TaxonomyPostgres,
  withAccount,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "../app";
import { zoneStockFor } from "../zone-stock";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;
type Res = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

// US-WUN-02 and US-ENT-07: the zones 2 to 4 that hold an undecided Discover species (`zoneStockFor(pool).discoverable`),
// read against the real database. The file runs in a database of its own (`createFileDatabase`), so no taxonomy build
// or species of another file can change these answers. The tenant test (P-04) shows that a second account never does.
const TZ = "Europe/Berlin";
const run = `dz${randomUUID()
  .replace(/[^a-f]/g, "")
  .padEnd(8, "x")
  .slice(0, 8)}`;
const genus = `Zonedisc${run}`;
const FP = `dz-${run}`;
const provenance = {
  source: "opentree",
  url: "https://example.test/opentree",
  retrievedAt: "2026-10-06T10:00:00Z",
};
const taxon = (latinName: string) => ({
  latinName,
  lineage: {
    ottId: 1,
    acceptedName: latinName,
    genus,
    family: `Zonefamily${run}`,
    order: null,
    provenance,
  },
  text: null,
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});

// The three approved species of the file: alpha in zone 3, beta in zone 2, gamma in zone 4.
const alpha = `${genus} alpha`;
const beta = `${genus} beta`;
const gamma = `${genus} gamma`;
const alphaId = randomUUID();
const betaId = randomUUID();
const gammaId = randomUUID();
const operator = randomUUID();

// One account per test, so that the tests do not depend on their order.
const solo = `dz-solo-${randomUUID()}`;
const mixed = `dz-mixed-${randomUUID()}`;
const decided = `dz-decided-${randomUUID()}`;
const discarder = `dz-discard-${randomUUID()}`;
const tenantA = `dz-ta-${randomUUID()}`;
const tenantB = `dz-tb-${randomUUID()}`;
const subjects = [solo, mixed, decided, discarder, tenantA, tenantB];

let database: Awaited<ReturnType<typeof createFileDatabase>> | undefined;
let pool: Pool;
let admin: Pool;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;

async function call(sub: string, method: string, path: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer valid:${sub}`,
  };
  if (method !== "GET") headers["idempotency-key"] = randomUUID();
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** One approved species (reviewed, so it is in the shared tree and the Discover facts) with its zone as standard level. */
async function approved(id: string, latinName: string, standardLevel: number) {
  await admin.query(
    "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')",
    [operator, id],
  );
  await admin.query(
    `insert into species (id, genus, epithet, latin_name, german_name, difficulty, standard_level, light_demand_lux,
       growth_measure, etiolation_signs, success_criteria, created_by)
     values ($1, $2, $3, $4, $5, 1, $6, 100, 'height', 'v', 'e', 'user')`,
    [id, genus, latinName.split(" ")[1], latinName, latinName.split(" ")[1], standardLevel],
  );
  const cases = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [id]),
  );
  await new ReviewPostgres(pool).decide(operator, cases.rows[0]?.id ?? "", "reviewed", null);
}

/** The internal account id of a subject: the zone stock is read by account id, not by subject. */
async function idOf(sub: string): Promise<string> {
  const row = await admin.query<{ id: string }>("select id from account where subject = $1", [sub]);
  const id = row.rows[0]?.id;
  if (!id) throw new Error(`no account for ${sub}`);
  return id;
}

/** The undecided zones 2 to 4 of an account, as the buffer warning reads them. */
const discoverable = async (sub: string) => zoneStockFor(pool).discoverable?.(await idOf(sub));

const plant = async (sub: string, speciesId: string) => {
  const r = await call(sub, "POST", "/specimens", { timeZone: TZ, speciesId, marker: "Karte" });
  expect(r.status).toBe(201);
};
const wish = async (sub: string, name: string) => {
  const r = await call(sub, "POST", "/wishes", { name });
  expect(r.status).toBe(201);
  return r.body["wish"].id as string;
};

beforeAll(async () => {
  database = await createFileDatabase("pflanzendex_discover_zones");
  pool = openPool(database.ownerUrl);
  admin = openPool(database.fixtureUrl, true);
  await migrate(pool);
  await admin.query("insert into account (id) values ($1)", [operator]);
  await admin.query("insert into account_role (account, role) values ($1, 'operator')", [operator]);
  await approved(alphaId, alpha, 3);
  await approved(betaId, beta, 2);
  await approved(gammaId, gamma, 4);
  await new TaxonomyPostgres(pool).replace({
    fingerprint: FP,
    builtAt: "2026-10-06T10:00:00Z",
    taxa: [alpha, beta, gamma].map(taxon),
    failures: [],
  });
  app = createApp({ reviewer, pool });
  // Each subject gets its account row with its first request, as the sign-in does.
  for (const sub of subjects) await call(sub, "GET", "/wishes/candidates");
}, 60_000);

afterAll(async () => {
  if (!database) return;
  try {
    await pool.end();
    await admin.end();
  } finally {
    await database.drop();
  }
});

describe("US-WUN-02 US-ENT-07 the zones that hold an undecided Discover species", () => {
  it("US-WUN-02 US-ENT-07 an undecided species in a warned zone gives its zone number: a keeper with no decisions gets zones 2, 3 and 4", async () => {
    expect(await discoverable(solo)).toEqual([2, 3, 4]);
  });

  it("US-WUN-02 US-ENT-07 the wishlist offers Entdecken for a warned zone that holds an undecided species", async () => {
    expect((await call(solo, "POST", "/light-zones/defaults", {})).status).toBe(201);
    const r = await call(solo, "GET", "/wishes/candidates");
    expect(r.body["replenishment"]).toMatchObject({ actions: { discover: true } });
  });

  it("US-WUN-02 US-ENT-07 a zone whose species are all caught or wished gives nothing: caught zone 3 and wished zone 4 leave zone 2; a wish of zone 2 leaves none", async () => {
    await plant(mixed, alphaId);
    await wish(mixed, gamma);
    expect(await discoverable(mixed)).toEqual([2]);
    await wish(mixed, beta);
    expect(await discoverable(mixed)).toEqual([]);
  });

  it("US-WUN-02 US-ENT-07 the wishlist stops offering Entdecken once every undecided species is decided", async () => {
    await plant(decided, alphaId);
    await wish(decided, gamma);
    await wish(decided, beta);
    expect((await call(decided, "POST", "/light-zones/defaults", {})).status).toBe(201);
    // Zone 2 holds one open wish, so it is warned, but its only species is wished: no discover action.
    const r = await call(decided, "GET", "/wishes/candidates");
    expect(r.body["replenishment"]).toMatchObject({ actions: { discover: false } });
  });

  it("US-WUN-02 US-ENT-07 a discarded wish is a decision too: the discarded species leaves its zone", async () => {
    const id = await wish(discarder, alpha);
    expect(await discoverable(discarder)).toEqual([2, 4]);
    const r = await call(discarder, "POST", `/wishes/${id}/discard`, {});
    expect(r.status).toBeLessThan(300);
    expect(await discoverable(discarder)).toEqual([2, 4]);
  });

  it("US-WUN-02 US-ENT-07 tenant (P-04): a second account that catches and wishes every species never changes the first account's zones", async () => {
    const before = await discoverable(tenantA);
    expect(before).toEqual([2, 3, 4]);
    await plant(tenantB, alphaId);
    await wish(tenantB, beta);
    await wish(tenantB, gamma);
    expect(await discoverable(tenantB)).toEqual([]);
    expect(await discoverable(tenantA)).toEqual(before);
    // The reverse: the first account's decisions do not reach the second one's answer either.
    await plant(tenantA, gammaId);
    await wish(tenantA, alpha);
    expect(await discoverable(tenantA)).toEqual([2]);
    expect(await discoverable(tenantB)).toEqual([]);
  });
});
