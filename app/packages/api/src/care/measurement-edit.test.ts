import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InMemoryObjectStore,
  MEASUREMENT_PURGE_JOB,
  thumbnailName,
  type JobRow,
} from "@pflanzendex/core";
import { migrate, openOwnerPool, openFixturePool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";
import { measurementPurgeHandlers } from "./measurement-operations";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-WAC-08: correct, delete and restore a measurement through the API (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: setup, cleanup and cross-tenant observation (QG-D1)
const run = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `wac8-${randomUUID()}`;
const subB = `wac8-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
// 2026-10-02 23:30 UTC: already October 3rd in Berlin (NFR-08).
const NOW = new Date("2026-10-02T23:30:00Z");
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

let counter = 0;
/** Letters only: the species names of the fixtures take letters (the run tag has no digits either). */
const label = (word: string) => `${word}${"abcdefghijklmnopqrstuvwxyz"[counter++]}`;
const newSpecimen = async (sub: string, name: string): Promise<string> => {
  const species = await call(sub, "POST", "/species", {
    latinName: `${name}${run} test`,
    germanName: `${name} ${run}`,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
  });
  const e = await call(sub, "POST", "/specimens", {
    speciesId: species.body["id"],
    timeZone: "Europe/Berlin",
  });
  return e.body["id"] as string;
};
const measure = (sub: string, id: string, input: Record<string, unknown>, key?: string | null) =>
  call(sub, "POST", `/specimens/${id}/measurements`, { timeZone: "Europe/Berlin", ...input }, key);
const rowPath = (specimen: string, measurement: string) =>
  `/specimens/${specimen}/measurements/${measurement}`;
const listed = async (sub: string, specimen: string) =>
  (await call(sub, "GET", `/specimens/${specimen}/measurements`)).body["measurements"] as Record<
    string,
    unknown
  >[];

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool, clock: () => NOW });
});
afterAll(async () => {
  // Specimens first (with their measurements): the reference to the species is on delete restrict (AB-10).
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

describe("US-WAC-08 sign-in and input", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  it.each([
    ["PUT", rowPath(id, id)],
    ["DELETE", rowPath(id, id)],
    ["POST", `/specimens/${id}/measurements/restore`],
  ])("US-WAC-08 %s %s without token: 401", async (method, path) => {
    expect((await call(null, method, path, method === "DELETE" ? undefined : {})).status).toBe(401);
  });

  it("US-WAC-08 without Idempotency-Key: 400 with a stable code, nothing changes", async () => {
    const e = await newSpecimen(subA, label("Schluessel"));
    const m = await measure(subA, e, { value: 10, date: "2026-09-01" });
    const id = m.body["id"] as string;
    const put = await call(subA, "PUT", rowPath(e, id), { value: 11 }, null);
    const del = await call(subA, "DELETE", rowPath(e, id), undefined, null);
    const restore = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {}, null);
    for (const r of [put, del, restore])
      expect(r).toMatchObject({
        status: 400,
        body: { error: { code: "idempotency.key_missing" } },
      });
    expect(await listed(subA, e)).toMatchObject([{ id, value: 10 }]);
  });
});

describe("US-WAC-08 correction through the API", () => {
  it("US-WAC-08 PUT sets date and value and the Measure view shows the corrected series", async () => {
    const e = await newSpecimen(subA, label("Korrektur"));
    const m = await measure(subA, e, { value: 10, date: "2026-09-01" });
    const id = m.body["id"] as string;
    const r = await call(subA, "PUT", rowPath(e, id), {
      timeZone: "Europe/Berlin",
      date: "2026-09-02",
      value: 12,
    });
    expect(r).toMatchObject({ status: 200, body: { id, date: "2026-09-02", value: 12 } });
    expect(await listed(subA, e)).toMatchObject([{ id, date: "2026-09-02", value: 12 }]);
  });

  it("US-WAC-08 PUT with a value off the 0.5 grid: 400 input.invalid, the row keeps its value", async () => {
    const e = await newSpecimen(subA, label("Gitter"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const r = await call(subA, "PUT", rowPath(e, id), {
      timeZone: "Europe/Berlin",
      date: "2026-09-02",
      value: 12.3,
    });
    expect(r).toMatchObject({ status: 400, body: { error: { code: "input.invalid" } } });
    expect(await listed(subA, e)).toMatchObject([{ id, value: 10 }]);
  });

  it("US-WAC-08 a foreign account cannot correct the measurement: 404 measurement.not_found, nothing changes", async () => {
    const e = await newSpecimen(subA, label("Fremd"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const r = await call(subB, "PUT", rowPath(e, id), {
      timeZone: "Europe/Berlin",
      date: "2026-09-02",
      value: 12,
    });
    expect(r).toMatchObject({ status: 404, body: { error: { code: "measurement.not_found" } } });
    expect(await listed(subA, e)).toMatchObject([{ id, value: 10 }]);
  });
});

describe("US-WAC-08 deletion and restore through the API", () => {
  it("US-WAC-08 DELETE answers the removed row and the view no longer lists it", async () => {
    const e = await newSpecimen(subA, label("Loeschen"));
    const m = await measure(subA, e, {
      value: 10,
      date: "2026-09-01",
      quality: "etiolated",
      note: "Im Fenster",
    });
    const id = m.body["id"] as string;
    const r = await call(subA, "DELETE", rowPath(e, id));
    expect(r).toMatchObject({
      status: 200,
      body: {
        id,
        specimenId: e,
        date: "2026-09-01",
        value: 10,
        quality: "etiolated",
        note: "Im Fenster",
      },
    });
    expect(await listed(subA, e)).toEqual([]);
  });

  it("US-WAC-08 a foreign account cannot delete the measurement: 404, and it stays", async () => {
    const e = await newSpecimen(subA, label("Behalten"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const r = await call(subB, "DELETE", rowPath(e, id));
    expect(r).toMatchObject({ status: 404, body: { error: { code: "measurement.not_found" } } });
    expect(await listed(subA, e)).toMatchObject([{ id }]);
  });

  it("US-WAC-08 the snapshot of a delete restores the measurement with the same id and values: 201", async () => {
    const e = await newSpecimen(subA, label("Zurueck"));
    const m = await measure(subA, e, { value: 10, date: "2026-09-01", note: "Im Fenster" });
    const id = m.body["id"] as string;
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    const r = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(r).toMatchObject({ status: 201, body: { id, value: 10, date: "2026-09-01" } });
    expect(await listed(subA, e)).toMatchObject([{ id, value: 10, note: "Im Fenster" }]);
  });

  it("US-WAC-08 a restore of an id that exists again: 409 measurement.exists, nothing is written twice", async () => {
    const e = await newSpecimen(subA, label("Doppelt"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    const again = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(again).toMatchObject({ status: 409, body: { error: { code: "measurement.exists" } } });
    expect(await listed(subA, e)).toHaveLength(1);
  });

  it("US-WAC-08 another account cannot restore A's snapshot onto its own specimen: 409, A's row stays", async () => {
    const e = await newSpecimen(subA, label("Quelle"));
    const eB = await newSpecimen(subB, label("Ziel"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    const sameId = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(sameId.status).toBe(201);
    // B names its own specimen in the snapshot: the body and the path agree (a different one is refused, see below).
    const foreign = await call(subB, "POST", `/specimens/${eB}/measurements/restore`, {
      ...snapshot,
      specimenId: eB,
      timeZone: "Europe/Berlin",
    });
    expect(foreign).toMatchObject({ status: 409, body: { error: { code: "measurement.exists" } } });
    expect(await listed(subB, eB)).toEqual([]);
  });

  it("US-WAC-08 a restore whose snapshot names another specimen than its path is refused by name, nothing is written", async () => {
    const e = await newSpecimen(subA, label("Andere"));
    const eP = await newSpecimen(subA, label("Pfad"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    const r = await call(subA, "POST", `/specimens/${eP}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(r).toMatchObject({
      status: 400,
      body: {
        error: { code: "input.invalid", details: [{ field: "specimenId", code: "input.invalid" }] },
      },
    });
    expect(JSON.stringify(r.body)).not.toContain(e);
    expect(await listed(subA, e)).toEqual([]);
    expect(await listed(subA, eP)).toEqual([]);
  });

  it("US-WAC-08 a restore on a specimen of another account: 404 specimen.not_found", async () => {
    const e = await newSpecimen(subA, label("Eigen"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    const r = await call(subB, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(r).toMatchObject({ status: 404, body: { error: { code: "specimen.not_found" } } });
  });

  it("US-WAC-08 a correction, a delete or a restore on an archived specimen: 409 specimen.archived", async () => {
    const e = await newSpecimen(subA, label("Archiv"));
    const created = (await measure(subA, e, { value: 10 })).body;
    const id = created["id"] as string;
    await call(subA, "POST", `/specimens/${e}/archive`, {
      reason: "eingegangen",
      timeZone: "Europe/Berlin",
    });
    const put = await call(subA, "PUT", rowPath(e, id), {
      timeZone: "Europe/Berlin",
      date: "2026-09-02",
      value: 12,
    });
    const del = await call(subA, "DELETE", rowPath(e, id));
    const restore = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...created,
      timeZone: "Europe/Berlin",
    });
    expect(put).toMatchObject({ status: 409, body: { error: { code: "specimen.archived" } } });
    expect(del).toMatchObject({ status: 409, body: { error: { code: "specimen.archived" } } });
    expect(restore).toMatchObject({ status: 409, body: { error: { code: "specimen.archived" } } });
  });

  it("US-WAC-08 a restore of an id that never existed: 404 measurement.not_found, nothing is written", async () => {
    const e = await newSpecimen(subA, label("Unbekannt"));
    const created = (await measure(subA, e, { value: 10 })).body;
    const r = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...created,
      id: randomUUID(),
      timeZone: "Europe/Berlin",
    });
    expect(r).toMatchObject({ status: 404, body: { error: { code: "measurement.not_found" } } });
    expect(await listed(subA, e)).toMatchObject([{ id: created["id"] }]);
  });

  it("US-WAC-08 a deleted measurement of another account is not_found for B, and A still restores it", async () => {
    const e = await newSpecimen(subA, label("Ausgeblendet"));
    const eB = await newSpecimen(subB, label("Nachbar"));
    const id = (await measure(subA, e, { value: 10 })).body["id"] as string;
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    const foreign = await call(subB, "POST", `/specimens/${eB}/measurements/restore`, {
      ...snapshot,
      specimenId: eB,
      timeZone: "Europe/Berlin",
    });
    expect(foreign).toMatchObject({
      status: 404,
      body: { error: { code: "measurement.not_found" } },
    });
    expect(await listed(subB, eB)).toEqual([]);
    const own = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(own).toMatchObject({ status: 201, body: { id } });
  });

  it("US-WAC-08 the purge job drops the deleted row and its photo object; a restore after it is not_found", async () => {
    const e = await newSpecimen(subA, label("Endgueltig"));
    const id = (await measure(subA, e, { value: 10, date: "2026-09-01" })).body["id"] as string;
    const photo = `${randomUUID()}.webp`;
    await admin.query("update measurement set photo = $2 where id = $1", [id, photo]);
    const snapshot = (await call(subA, "DELETE", rowPath(e, id))).body;
    const account = await admin.query<{ id: string }>("select id from account where subject = $1", [
      subA,
    ]);
    const accountId = account.rows[0]?.id ?? "";
    const store = new InMemoryObjectStore();
    await store.put(accountId, photo, new Uint8Array([1]), "image/webp");
    await store.put(accountId, thumbnailName(photo), new Uint8Array([2]), "image/webp");
    const job: JobRow = {
      id: randomUUID(),
      type: MEASUREMENT_PURGE_JOB,
      dedupeKey: `${id}:${NOW.toISOString()}`,
      payload: { accountId, measurementId: id, deletedAt: NOW.toISOString() },
      status: "running",
      attempts: 1,
      maxAttempts: 12,
      runAt: NOW,
      expiresAt: null,
      lastError: null,
    };
    await measurementPurgeHandlers(pool, store)[MEASUREMENT_PURGE_JOB](job, NOW);
    expect(store.objectCount()).toBe(0);
    expect(await listed(subA, e)).toEqual([]);
    const late = await call(subA, "POST", `/specimens/${e}/measurements/restore`, {
      ...snapshot,
      timeZone: "Europe/Berlin",
    });
    expect(late).toMatchObject({ status: 404, body: { error: { code: "measurement.not_found" } } });
  });
});
