import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdTaxonLock, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;
type Response = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

// US-BES-10 (Q-166) over HTTP with real PostgreSQL (`make db-up`): a keeper proposes a rejected species again, in place.
let pool: Pool;
let admin: Pool; // superuser fixture pool: the operator role and cleanup (QG-D1)
// The approved species of this file change the fingerprint of the taxonomy build, so the file holds the shared taxon
// lock (see `holdTaxonLock`) while it owns them; the build file waits for it (issue 3040).
let releaseTaxa: (() => Promise<void>) | undefined;
// Letters only: a Latin name contains no digits.
const run = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subKeeper = `art-${randomUUID()}`;
const subOther = `art-${randomUUID()}`;
const subOperator = `art-${randomUUID()}`;
const UNKNOWN = "00000000-0000-4000-8000-000000000001";
const REASON = "Die Quelle passt nicht zur Art.";
const verifier: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;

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
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const profile = (name: string, extra: Record<string, unknown> = {}) => ({
  latinName: name,
  germanName: `Testname ${name}`,
  difficulty: 2,
  standardLevel: 3,
  lightDemandLux: 40000,
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  successCriteria: "Dichte, flache Rosette.",
  source: "RHS",
  ...extra,
});

/** The review case of a species, as the operator's list shows it. */
async function caseOf(speciesId: string): Promise<string> {
  const list = await call(subOperator, "GET", "/review");
  const entry = list.body["entries"].find(
    (e: { species: { id: string } | null }) => e.species?.id === speciesId,
  );
  if (!entry) throw new Error(`species ${speciesId} is not in the review list (${list.status})`);
  return entry.reviewCase.id as string;
}

/** The keeper proposes `name`, the operator rejects it with a reason. Returns the species id. */
async function reject(sub: string, name: string): Promise<string> {
  const fresh = await call(sub, "POST", "/species", profile(name));
  expect(fresh.status).toBe(201);
  const id = fresh.body["id"] as string;
  const r = await call(subOperator, "POST", `/review/${await caseOf(id)}/decide`, {
    status: "rejected",
    reason: REASON,
  });
  expect(r.status).toBe(200);
  return id;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  releaseTaxa = await holdTaxonLock(admin);
  await migrate(pool);
  app = createApp({ reviewer: verifier, pool });
  for (const sub of [subKeeper, subOther, subOperator]) await call(sub, "GET", "/species");
  await admin.query(
    "insert into account_role (account, role) select id, 'operator' from account where subject = $1",
    [subOperator],
  );
});
afterAll(async () => {
  const subs = [subKeeper, subOther, subOperator];
  await admin.query(
    `delete from species where id in (select object_id from review_case
       where account_id in (select id from account where subject = any($1)))`,
    [subs],
  );
  await admin.query("delete from account where subject = any($1)", [subs]);
  await releaseTaxa?.();
  await pool.end();
  await admin.end();
});

describe("US-BES-10 repropose a rejected proposal over HTTP (Q-166)", () => {
  it("US-BES-10 POST /species/:id/repropose without token: 401", async () => {
    expect((await call(null, "POST", `/species/${UNKNOWN}/repropose`, {})).status).toBe(401);
  });

  it("US-BES-10 the species read offers propose-again only to the creator of a rejected proposal", async () => {
    const name = `Gasteria ${run}a`;
    const fresh = await call(subKeeper, "POST", "/species", profile(name));
    const id = fresh.body["id"] as string;
    expect((await call(subKeeper, "GET", `/species/${id}`)).body).toMatchObject({
      reproposeAvailable: false,
    });
    await call(subOperator, "POST", `/review/${await caseOf(id)}/decide`, {
      status: "rejected",
      reason: REASON,
    });
    expect((await call(subKeeper, "GET", `/species/${id}`)).body).toMatchObject({
      reproposeAvailable: true,
      reviewStatus: "rejected",
    });
    const foreign = await call(subOther, "GET", `/species/${id}`);
    expect(foreign).toMatchObject({ status: 404, body: { error: { code: "species.not_found" } } });
  });

  it("US-BES-10 propose again: 200, the species keeps its id, takes the new values and is a proposal again", async () => {
    const name = `Gasteria ${run}b`;
    const id = await reject(subKeeper, name);
    const r = await call(
      subKeeper,
      "POST",
      `/species/${id}/repropose`,
      profile(name, { germanName: `Neu ${run}` }),
    );
    expect(r).toMatchObject({
      status: 200,
      body: { id, reviewStatus: "proposal", germanName: `Neu ${run}`, own: true },
    });
  });

  it("US-BES-10 an Idempotency-Key replay answers the first answer again and does not repropose twice", async () => {
    const name = `Gasteria ${run}c`;
    const id = await reject(subKeeper, name);
    const key = randomUUID();
    const input = profile(name, { germanName: `Erneut ${run}` });
    const first = await call(subKeeper, "POST", `/species/${id}/repropose`, input, key);
    const again = await call(subKeeper, "POST", `/species/${id}/repropose`, input, key);
    expect(first.status).toBe(200);
    expect(again).toEqual(first);
  });

  it("US-BES-10 an open proposal is refused with 409 review.not_rejected and nothing changes", async () => {
    const name = `Gasteria ${run}d`;
    const fresh = await call(subKeeper, "POST", "/species", profile(name));
    const id = fresh.body["id"] as string;
    const r = await call(
      subKeeper,
      "POST",
      `/species/${id}/repropose`,
      profile(name, { germanName: `Anders ${run}` }),
    );
    expect(r).toMatchObject({ status: 409, body: { error: { code: "review.not_rejected" } } });
    expect((await call(subKeeper, "GET", `/species/${id}`)).body["germanName"]).toBe(
      `Testname ${name}`,
    );
  });

  it("US-BES-10 a foreign keeper cannot propose again: 404 species.not_found, the rejected proposal is unchanged", async () => {
    const name = `Gasteria ${run}e`;
    const id = await reject(subKeeper, name);
    const r = await call(
      subOther,
      "POST",
      `/species/${id}/repropose`,
      profile(name, { germanName: `Fremd ${run}` }),
    );
    expect(r).toMatchObject({ status: 404, body: { error: { code: "species.not_found" } } });
    expect((await call(subKeeper, "GET", `/species/${id}`)).body).toMatchObject({
      reviewStatus: "rejected",
      germanName: `Testname ${name}`,
    });
  });

  it("US-BES-10 a reviewer cannot propose again: 404 species.not_found, the status stays rejected", async () => {
    const name = `Gasteria ${run}f`;
    const id = await reject(subKeeper, name);
    const r = await call(subOperator, "POST", `/species/${id}/repropose`, profile(name));
    expect(r).toMatchObject({ status: 404, body: { error: { code: "species.not_found" } } });
    expect((await call(subKeeper, "GET", `/species/${id}`)).body["reviewStatus"]).toBe("rejected");
  });

  it("US-BES-10 a repropose that duplicates another visible species is refused with 409 species.duplicate and names it (FR-BES-03)", async () => {
    const other = await call(subOther, "POST", "/species", profile(`Gasteria ${run}g`));
    expect(other.status).toBe(201);
    const approved = await call(
      subOperator,
      "POST",
      `/review/${await caseOf(other.body["id"])}/decide`,
      {
        status: "reviewed",
      },
    );
    expect(approved.status).toBe(200);
    const id = await reject(subKeeper, `Gasteria ${run}h`);
    const r = await call(
      subKeeper,
      "POST",
      `/species/${id}/repropose`,
      profile(`Gasteria ${run}g`),
    );
    expect(r).toMatchObject({
      status: 409,
      body: { error: { code: "species.duplicate", data: { existing: { id: other.body["id"] } } } },
    });
  });

  it("US-BES-10 the reviewer's list shows the earlier rejection of a proposed-again case, without the decider (P-05)", async () => {
    const name = `Gasteria ${run}i`;
    const fresh = await call(subKeeper, "POST", "/species", profile(name));
    const id = fresh.body["id"] as string;
    // A rejected case leaves the queue, so its id is read before the rejection.
    const caseId = await caseOf(id);
    await call(subOperator, "POST", `/review/${caseId}/decide`, {
      status: "rejected",
      reason: REASON,
    });
    const r = await call(
      subKeeper,
      "POST",
      `/species/${id}/repropose`,
      profile(name, { germanName: `Zweit ${run}` }),
    );
    expect(r.status).toBe(200);
    const list = await call(subOperator, "GET", "/review");
    const entry = list.body["entries"].find(
      (e: { reviewCase: { id: string } }) => e.reviewCase.id === caseId,
    );
    expect(entry?.history).toHaveLength(1);
    const [h] = entry.history;
    expect(Object.keys(h).sort()).toEqual([
      "caseId",
      "decidedAt",
      "previous",
      "previousTradeNames",
      "reason",
    ]);
    expect(h).toMatchObject({
      caseId,
      reason: REASON,
      previous: { germanName: `Testname ${name}` },
    });
    expect(JSON.stringify(h)).not.toMatch(/decided_?[bB]y/);
  });
});
