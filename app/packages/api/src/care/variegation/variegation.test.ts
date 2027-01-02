import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InMemoryObjectStore,
  MEDIA_LIMITS,
  VARIEGATION_PHOTO_PURGE_JOB,
  ok,
  thumbnailName,
  type ImageProcessor,
  type JobRow,
} from "@pflanzendex/core";
import { migrate, openOwnerPool, openFixturePool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { variegationPurgeHandlers } from "./variegation-operations";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-VAR-07: the variegation events through the API (real PostgreSQL, `make db-up`; image processing replaced by a stub,
// in-memory object store). The processing itself (EXIF and GPS removed) is covered by the media tests (US-WAC-06).
const variant = (bytes: Uint8Array, width: number) => ({
  bytes,
  contentType: MEDIA_LIMITS.storedType,
  width,
  height: width,
});
const processor: ImageProcessor = {
  process: async (input) => ok({ ...variant(input, 32), thumbnail: variant(input, 16) }),
};
let pool: Pool;
let admin: Pool; // superuser fixture pool: setup, cleanup and cross-tenant observation (QG-D1)
const subA = `var7-${randomUUID()}`;
const subB = `var7-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
// 2026-10-02 23:30 UTC: already October 3rd in Berlin (NFR-08).
const NOW = new Date("2026-10-02T23:30:00Z");
const store = new InMemoryObjectStore();
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string | null,
  method: string,
  path: string,
  init: { body?: unknown; type?: string; key?: string | null } = {},
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": init.type ?? "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  const key = init.key === undefined ? randomUUID() : init.key;
  if (key) headers["idempotency-key"] = key;
  const body = init.type ? init.body : JSON.stringify(init.body);
  const res = await app.request(path, {
    method,
    headers,
    ...(init.body === undefined ? {} : { body: body as NonNullable<RequestInit["body"]> }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** A genus of its own: letters only (the catalog name rule, DM-BES-01). */
const genus = (): string =>
  "V" +
  randomUUID()
    .replace(/-/g, "")
    .replace(/\d/g, (digit) => "ghijklmnop".charAt(Number(digit)))
    .slice(0, 12);

/** A plant of a new catalog entry of the keeper; a quoted part makes the entry a cultivar (US-VAR-01). */
const newPlant = async (sub: string, cultivar = true): Promise<string> => {
  const name = `${genus()} variabilis${cultivar ? " 'Albo'" : ""}`;
  const species = await call(sub, "POST", "/species", {
    body: {
      latinName: name,
      germanName: name,
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    },
  });
  expect(species).toMatchObject({ status: 201 });
  const specimen = await call(sub, "POST", "/specimens", {
    body: { speciesId: species.body["id"], timeZone: "Europe/Berlin" },
  });
  expect(specimen).toMatchObject({ status: 201 });
  return specimen.body["id"] as string;
};

const events = (plant: string) => `/specimens/${plant}/variegation-events`;
const log = (
  sub: string,
  plant: string,
  input: Record<string, unknown> = {},
  key?: string | null,
) =>
  call(sub, "POST", events(plant), {
    body: { timeZone: "Europe/Berlin", type: "half_moon_leaf", ...input },
    ...(key === undefined ? {} : { key }),
  });
const logged = async (sub: string, plant: string, input: Record<string, unknown> = {}) => {
  const r = await log(sub, plant, input);
  expect(r).toMatchObject({ status: 201 });
  return r.body["id"] as string;
};
const correct = (sub: string, plant: string, id: string, input: Record<string, unknown> = {}) =>
  call(sub, "PUT", `${events(plant)}/${id}`, {
    body: {
      timeZone: "Europe/Berlin",
      date: "2026-09-20",
      type: "cut_back_node",
      note: null,
      confirmed: true,
      ...input,
    },
  });
const remove = (sub: string, plant: string, id: string, body: unknown = { confirmed: true }) =>
  call(sub, "DELETE", `${events(plant)}/${id}`, { body });
const history = async (sub: string, plant: string) =>
  (await call(sub, "GET", events(plant))).body as {
    keeperOff: boolean;
    variegated: boolean;
    events: { id: string; date: string; type: string; note: string | null; photo: string | null }[];
  };
const upload = (sub: string, plant: string, id: string, bytes: Uint8Array, query = "") =>
  call(sub, "POST", `${events(plant)}/${id}/photo${query}`, {
    body: bytes,
    type: "image/jpeg",
  });
const jpeg = async (shade: number): Promise<Uint8Array> =>
  new Uint8Array(
    await sharp({
      create: { width: 32, height: 24, channels: 3, background: { r: shade, g: 120, b: 60 } },
    })
      .jpeg()
      .toBuffer(),
  );

const stored = async (account: string, name: string): Promise<boolean> =>
  (await store.get(account, name)).ok;
const accountId = async (sub: string): Promise<string> =>
  (await admin.query<{ id: string }>("select id from account where subject = $1", [sub])).rows[0]
    ?.id ?? "";
/** Runs the queued photo purge jobs of one account, as the worker would. */
async function purgePhotos(sub: string): Promise<number> {
  const id = await accountId(sub);
  const queued = await admin.query<{ payload: Record<string, unknown> }>(
    "select payload from job where type = $1 and payload ->> 'accountId' = $2",
    [VARIEGATION_PHOTO_PURGE_JOB, id],
  );
  const handler = variegationPurgeHandlers(store)[VARIEGATION_PHOTO_PURGE_JOB];
  for (const { payload } of queued.rows) await handler({ payload } as unknown as JobRow, NOW);
  return queued.rows.length;
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({
    reviewer,
    pool,
    clock: () => NOW,
    media: { store, processor },
  });
});
afterAll(async () => {
  // Specimens first: the reference to the species is on delete restrict (AB-10).
  await admin.query(
    "delete from specimen where account_id in (select id from account where subject = any($1))",
    [[subA, subB]],
  );
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await pool.end();
  await admin.end();
});

describe("US-VAR-07 the variegation events through the API", () => {
  it("US-VAR-07 without a sign-in every route answers 401 (P-04)", async () => {
    const plant = randomUUID();
    const one = `${events(plant)}/${randomUUID()}`;
    for (const [method, path] of [
      ["GET", events(plant)],
      ["POST", events(plant)],
      ["PUT", one],
      ["DELETE", one],
      ["POST", `${one}/photo`],
      ["GET", `${one}/photo`],
    ] as const) {
      expect((await call(null, method, path)).status).toBe(401);
    }
  });

  it("US-VAR-07 logs each of the five types with the date of today and lists them newest first", async () => {
    const plant = await newPlant(subA);
    await logged(subA, plant, { type: "reverted_green_leaf", date: "2026-09-01" });
    for (const type of ["all_white_leaf", "half_moon_leaf", "cut_back_node", "variegated_leaf"])
      await logged(subA, plant, { type });
    const view = await history(subA, plant);
    expect(view).toMatchObject({ variegated: true, keeperOff: false });
    expect(view.events).toHaveLength(5);
    expect(view.events[0]).toMatchObject({ date: "2026-10-03", note: null, photo: null });
    expect(view.events[4]).toMatchObject({ date: "2026-09-01", type: "reverted_green_leaf" });
  });

  it("US-VAR-07 keeps the leaf note", async () => {
    const plant = await newPlant(subA);
    await logged(subA, plant, { note: "Halb weiß am dritten Blatt" });
    expect((await history(subA, plant)).events[0]).toMatchObject({
      note: "Halb weiß am dritten Blatt",
    });
  });

  it("US-VAR-07 a plant that is no variegated cultivar offers no logging and the write is refused", async () => {
    const plant = await newPlant(subA, false);
    expect(await history(subA, plant)).toMatchObject({ variegated: false, events: [] });
    expect(await log(subA, plant)).toMatchObject({
      status: 409,
      body: { error: { code: "variegation.not_variegated" } },
    });
    expect((await history(subA, plant)).events).toEqual([]);
  });

  it("US-VAR-07 a future date, an unknown type and a long note are refused and nothing is written", async () => {
    const plant = await newPlant(subA);
    expect(await log(subA, plant, { date: "2026-10-04" })).toMatchObject({
      status: 400,
      body: { error: { code: "variegation.date_in_future" } },
    });
    expect(await log(subA, plant, { type: "pink_leaf" })).toMatchObject({
      status: 400,
      body: { error: { code: "input.invalid" } },
    });
    expect(await log(subA, plant, { note: "a".repeat(501) })).toMatchObject({
      status: 400,
      body: { error: { code: "variegation.note_invalid" } },
    });
    expect((await history(subA, plant)).events).toEqual([]);
  });

  it("US-VAR-07 US-QS-03 the same save sent twice logs one event; without a key nothing is written", async () => {
    const plant = await newPlant(subA);
    const key = randomUUID();
    const first = await log(subA, plant, {}, key);
    const again = await log(subA, plant, {}, key);
    expect(again.body["id"]).toBe(first.body["id"]);
    expect(await log(subA, plant, {}, null)).toMatchObject({
      status: 400,
      body: { error: { code: "idempotency.key_missing" } },
    });
    expect((await history(subA, plant)).events).toHaveLength(1);
  });

  it("US-VAR-07 corrects and removes only with the keeper's confirmation", async () => {
    const plant = await newPlant(subA);
    const id = await logged(subA, plant);
    for (const refused of [
      await correct(subA, plant, id, { confirmed: undefined }),
      await remove(subA, plant, id, {}),
    ])
      expect(refused).toMatchObject({ status: 400, body: { error: { code: "input.invalid" } } });
    expect((await history(subA, plant)).events[0]).toMatchObject({ type: "half_moon_leaf" });
    expect(await correct(subA, plant, id, { note: "Nachgetragen" })).toMatchObject({
      status: 200,
      body: { id, date: "2026-09-20", type: "cut_back_node", note: "Nachgetragen" },
    });
    expect(await remove(subA, plant, id)).toMatchObject({ status: 200, body: { id } });
    expect((await history(subA, plant)).events).toEqual([]);
  });

  it("US-VAR-07 a malformed plant id is not found, never a server error (P-04)", async () => {
    for (const path of [events("abc"), "/specimens/abc/leaves"])
      expect((await call(subA, "GET", path)).status, path).toBe(404);
  });

  it("US-VAR-07 where the entry is no cultivar any more the events stay, to be corrected and removed, not logged (P-10)", async () => {
    const [plant, plain] = [await newPlant(subA), await newPlant(subA, false)];
    const id = await logged(subA, plant);
    // What a catalog merge into a species that is no cultivar does to the plant.
    await admin.query(
      "update specimen set species_id = (select species_id from specimen where id = $2) where id = $1",
      [plant, plain],
    );
    expect(await history(subA, plant)).toMatchObject({ variegated: false, events: [{ id }] });
    expect(await log(subA, plant)).toMatchObject({
      body: { error: { code: "variegation.not_variegated" } },
    });
    expect((await correct(subA, plant, id)).status).toBe(200);
    expect((await remove(subA, plant, id)).status).toBe(200);
  });

  it("US-VAR-07 · US-QS-32 an archived plant keeps its events and their photos readable, and takes no write", async () => {
    const plant = await newPlant(subA);
    const id = await logged(subA, plant);
    expect((await upload(subA, plant, id, await jpeg(30))).status).toBe(201);
    const archived = await call(subA, "POST", `/specimens/${plant}/archive`, {
      body: { timeZone: "Europe/Berlin", reason: "abgegeben" },
    });
    expect(archived.status).toBe(200);
    expect((await history(subA, plant)).events).toMatchObject([{ id }]);
    const photo = await app.request(`${events(plant)}/${id}/photo?size=thumb`, {
      headers: { authorization: `Bearer valid:${subA}` },
    });
    expect(photo.status).toBe(200);
    expect(await remove(subA, plant, id)).toMatchObject({
      body: { error: { code: "specimen.archived" } },
    });
  });

  it("US-VAR-07 another account gets not found on every route and the event stays (P-04)", async () => {
    const plant = await newPlant(subA);
    const id = await logged(subA, plant, { note: "Nur meine" });
    expect((await call(subB, "GET", events(plant))).status).toBe(404);
    expect((await log(subB, plant)).status).toBe(404);
    for (const foreign of [await correct(subB, plant, id), await remove(subB, plant, id)])
      expect(foreign).toMatchObject({
        status: 404,
        body: { error: { code: "variegation.not_found" } },
      });
    expect((await upload(subB, plant, id, await jpeg(1))).status).toBe(404);
    expect((await call(subB, "GET", `${events(plant)}/${id}/photo`)).status).toBe(404);
    expect((await history(subA, plant)).events).toMatchObject([{ id, note: "Nur meine" }]);
  });

  it("US-VAR-07 US-WAC-06 stores the photo, asks before it is replaced, reads it back and drops the old object", async () => {
    const plant = await newPlant(subA);
    const id = await logged(subA, plant);
    const first = await upload(subA, plant, id, await jpeg(10));
    expect(first).toMatchObject({ status: 201, body: { eventId: id, replaced: false } });
    const old = first.body["photo"] as string;
    const read = await app.request(`${events(plant)}/${id}/photo?size=thumb`, {
      headers: { authorization: `Bearer valid:${subA}` },
    });
    expect([read.status, read.headers.get("content-type")]).toEqual([200, "image/webp"]);
    expect(await upload(subA, plant, id, await jpeg(20))).toMatchObject({
      status: 409,
      body: { error: { code: "variegation.photo_exists" } },
    });
    const second = await upload(subA, plant, id, await jpeg(20), "?replace=true");
    expect(second).toMatchObject({ status: 201, body: { replaced: true } });
    await purgePhotos(subA);
    const account = await accountId(subA);
    expect([await stored(account, old), await stored(account, thumbnailName(old))]).toEqual([
      false,
      false,
    ]);
    expect((await history(subA, plant)).events[0]?.photo).toBe(second.body["photo"]);
  });

  it("US-VAR-07 NFR-12 a photo above the upload limit is refused and the event stays without one", async () => {
    const plant = await newPlant(subA);
    const id = await logged(subA, plant);
    const tooLarge = new Uint8Array(MEDIA_LIMITS.uploadMaxBytes + 1);
    expect(await upload(subA, plant, id, tooLarge)).toMatchObject({
      status: 413,
      body: { error: { code: "media.too_large" } },
    });
    expect((await history(subA, plant)).events[0]?.photo).toBeNull();
  });

  it("US-VAR-07 removing an event removes its photo objects too", async () => {
    const plant = await newPlant(subB);
    const id = await logged(subB, plant);
    const photo = (await upload(subB, plant, id, await jpeg(30))).body["photo"] as string;
    const account = await accountId(subB);
    expect(await stored(account, photo)).toBe(true);
    expect((await remove(subB, plant, id)).status).toBe(200);
    expect(await purgePhotos(subB)).toBe(1);
    expect([await stored(account, photo), await stored(account, thumbnailName(photo))]).toEqual([
      false,
      false,
    ]);
  });

  it("US-VAR-07 US-ONB-09 with the keeper switch off the history stays readable and writes are refused (P-12, P-10)", async () => {
    const plant = await newPlant(subA);
    const id = await logged(subA, plant);
    const set = (enabled: boolean) =>
      call(subA, "PUT", "/onboarding/switches/variegation", {
        body: { enabled, timeZone: "Europe/Berlin" },
      });
    expect((await set(false)).status).toBe(200);
    expect(await history(subA, plant)).toMatchObject({ keeperOff: true, events: [{ id }] });
    for (const refused of [
      await log(subA, plant),
      await correct(subA, plant, id),
      await remove(subA, plant, id),
      await upload(subA, plant, id, await jpeg(40)),
    ])
      expect(refused).toMatchObject({
        status: 409,
        body: { error: { code: "onboarding.keeper_off" } },
      });
    expect((await set(true)).status).toBe(200);
    expect(await history(subA, plant)).toMatchObject({ keeperOff: false, events: [{ id }] });
  });
});
