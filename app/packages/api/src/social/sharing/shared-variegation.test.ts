import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemoryObjectStore, MEDIA_LIMITS, ok, type ImageProcessor } from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { expectExactKeys, type KeyShape } from "../../exact-keys-test-helpers";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// The processing itself is covered by the media tests (TE-05, US-WAC-06): here the stored copy is the upload.
const variant = (bytes: Uint8Array, width: number) => ({
  bytes,
  contentType: MEDIA_LIMITS.storedType,
  width,
  height: width,
});
const processor: ImageProcessor = {
  process: async (input) => ok({ ...variant(input, 32), thumbnail: variant(input, 16) }),
};

// US-VAR-07, US-SOZ-04 (owner decision 2026-12-31), US-QG-05 QG-D2, P-05: of the variegation events of a shared plant a
// friend gets the type and the date, never the leaf note or the event photo. The check is by exact keys and by text, so a
// field added to any output later fails here (real PostgreSQL).
const NOTE = "Geheime Blattnotiz 4711";
const HIDDEN_NOTE = "Geheime Notiz der privaten Pflanze 0815";
const TZ = "timeZone=Europe/Berlin";
const SHARED_WITH_EVENTS: KeyShape = {
  id: true,
  speciesLatin: true,
  speciesGerman: true,
  name: true,
  caughtAt: true,
  isCutting: true,
  photoShared: true,
  photo: true,
  variegationEvents: [{ type: true, date: true }],
};

let pool: Pool;
let admin: Pool; // superuser fixture pool: cross-tenant setup and cleanup (QG-D1)
const [subA, subB, subC] = [0, 1, 2].map(() => `var7s-${randomUUID()}`) as [string, string, string];
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
  type?: string,
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": type ?? "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  if (method !== "GET") headers["idempotency-key"] = randomUUID();
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined
      ? {}
      : { body: (type ? body : JSON.stringify(body)) as NonNullable<RequestInit["body"]> }),
  });
  return { status: res.status, body: await res.json() };
}

const letters = () =>
  randomUUID()
    .replace(/-/g, "")
    .replace(/\d/g, (d) => "ghijklmnop".charAt(Number(d)))
    .slice(0, 12);

/** A new catalog entry of Anna; a quoted part of the Latin name makes it a cultivar (US-VAR-01). */
const newEntry = async (latinName: string): Promise<string> => {
  const species = await call(subA, "POST", "/species", {
    latinName,
    germanName: latinName,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
  });
  expect(species).toMatchObject({ status: 201 });
  return species.body.id as string;
};
/** A plant of a new cultivar entry of Anna; its label is the marker, so the hidden-text check below sees a stored value. */
const newPlant = async (label: string): Promise<string> => {
  const specimen = await call(subA, "POST", "/specimens", {
    speciesId: await newEntry(`V${letters()} variabilis 'Albo'`),
    timeZone: "Europe/Berlin",
    marker: label,
  });
  expect(specimen).toMatchObject({ status: 201 });
  return specimen.body.id as string;
};
const log = async (plant: string, type: string, date: string, note: string) => {
  const r = await call(subA, "POST", `/specimens/${plant}/variegation-events`, {
    timeZone: "Europe/Berlin",
    type,
    date,
    note,
  });
  expect(r).toMatchObject({ status: 201 });
  return r.body.id as string;
};
const share = (plant: string, value: "friends" | "private") =>
  call(subA, "PUT", `/sharing/specimens/${plant}`, { share: value, photos: true });

let shared = "";
let unshared = "";
let photoName = "";
let friendOfBen = ""; // Ben's friendship id for Anna

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({
    reviewer,
    pool,
    media: { store: new InMemoryObjectStore(), processor },
  });
  for (const sub of [subA, subB, subC]) await call(sub, "GET", "/account");
  shared = await newPlant("Geteiltpflanze");
  unshared = await newPlant("Privatpflanze");
  const event = await log(shared, "half_moon_leaf", "2026-03-02", NOTE);
  await log(shared, "variegated_leaf", "2026-04-05", NOTE);
  await log(unshared, "all_white_leaf", "2026-05-06", HIDDEN_NOTE);
  const path = `/specimens/${shared}/variegation-events/${event}/photo`;
  const bytes = new TextEncoder().encode("Blattfoto");
  expect((await call(subA, "POST", path, bytes, "image/jpeg")).status).toBe(201);
  const own = await call(subA, "GET", `/specimens/${shared}/variegation-events`);
  photoName = own.body.events.find((e: { id: string }) => e.id === event).photo as string;
  expect((await share(shared, "friends")).status).toBe(200);
  const { code } = (await call(subA, "POST", "/friends/invitations", {})).body;
  await call(subB, "POST", "/friends/requests", { code });
  const incoming = (await call(subA, "GET", "/friends/requests")).body.incoming[0].id;
  await call(subA, "POST", `/friends/requests/${incoming}/answer`, { decision: "accept" });
  friendOfBen = (await call(subB, "GET", "/friends")).body.friends[0].id;
  expect(
    (await call(subA, "POST", "/offers", { specimenId: shared, type: "cutting", mode: "swap" }))
      .status,
  ).toBe(201);
});
afterAll(async () => {
  const accounts = "select id from account where subject = any($1)";
  const subs = [[subA, subB, subC]];
  // The offer and the specimens first: both references are on delete restrict.
  await admin.query(`delete from offer where account_id in (${accounts})`, subs);
  await admin.query(`delete from specimen where account_id in (${accounts})`, subs);
  await admin.query("delete from account where subject = any($1)", subs);
  await pool.end();
  await admin.end();
});

const friendView = () => call(subB, "GET", `/friends/${friendOfBen}/shared?${TZ}`);
const preview = () => call(subA, "GET", `/sharing/preview?${TZ}`);
const EVENTS = [
  { type: "variegated_leaf", date: "2026-04-05" },
  { type: "half_moon_leaf", date: "2026-03-02" },
];
/** Nothing of a plant that is not shared, and neither a note nor a photo name of any plant (P-05). */
function expectNothingPrivate(body: unknown, output: string) {
  const json = JSON.stringify(body);
  for (const text of [NOTE, HIDDEN_NOTE, photoName, "all_white_leaf", "Privatpflanze"])
    expect(json, output).not.toContain(text);
}

describe("US-VAR-07 US-SOZ-04 US-QG-05 QG-D2 friends get the type and date of each event only", () => {
  it("US-VAR-07 the friend view and the owner's preview carry exactly type and date, newest first", async () => {
    for (const [output, r] of [
      ["GET /friends/:id/shared", await friendView()],
      ["GET /sharing/preview", await preview()],
    ] as const) {
      expect(r.status, output).toBe(200);
      expect(r.body.specimens, output).toHaveLength(1);
      expectExactKeys(r.body.specimens[0], SHARED_WITH_EVENTS, output);
      expect(r.body.specimens[0].variegationEvents, output).toEqual(EVENTS);
      expectNothingPrivate(r.body, output);
    }
  });

  it("US-VAR-07 no other friend output carries an event, a note or the photo", async () => {
    const outputs = {
      "GET /friends/:id/collection": `/friends/${friendOfBen}/collection?${TZ}`,
      "GET /feed": `/feed?${TZ}`,
      "GET /feed/banner": `/feed/banner?${TZ}`,
      "GET /exchange/offers": `/exchange/offers?${TZ}`,
    };
    for (const [output, path] of Object.entries(outputs)) {
      const r = await call(subB, "GET", path);
      expect(r.status, output).toBe(200);
      expectNothingPrivate(r.body, output);
      expect(JSON.stringify(r.body), output).not.toContain("half_moon_leaf");
      expect(JSON.stringify(r.body), output).not.toContain("variegationEvents");
    }
  });

  it("US-VAR-07 the event photo stays with its owner: a friend and a stranger get 404 on its route", async () => {
    const own = await call(subA, "GET", `/specimens/${shared}/variegation-events`);
    const event = own.body.events.find((e: { photo: string | null }) => e.photo !== null).id;
    const path = `/specimens/${shared}/variegation-events/${event}/photo`;
    for (const sub of [subB, subC]) expect((await call(sub, "GET", path)).status).toBe(404);
  });

  it("US-VAR-07 a stranger sees nothing through the friendship of another (P-04)", async () => {
    const r = await call(subC, "GET", `/friends/${friendOfBen}/shared?${TZ}`);
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.body)).not.toContain("half_moon_leaf");
  });

  it("US-VAR-07 US-ONB-09 the switch of the keeper does not tell friends anything (P-05)", async () => {
    const before = (await friendView()).body;
    const set = (enabled: boolean) =>
      call(subA, "PUT", "/onboarding/switches/variegation", {
        enabled,
        timeZone: "Europe/Berlin",
      });
    expect((await set(false)).status).toBe(200);
    expect((await friendView()).body).toEqual(before);
    expect((await set(true)).status).toBe(200);
  });

  it("US-VAR-07 a plant whose entry is no cultivar any more shares no event (a catalog merge does that)", async () => {
    const plain = await newEntry(`V${letters()} simplex`);
    const moved = "update specimen set species_id = $2 where id = $1";
    const read = "select species_id as id from specimen where id = $1";
    const before = (await admin.query<{ id: string }>(read, [shared])).rows[0]?.id;
    await admin.query(moved, [shared, plain]);
    for (const r of [await friendView(), await preview()]) {
      expect(r.body.specimens).toHaveLength(1);
      expect(r.body.specimens[0]).not.toHaveProperty("variegationEvents");
    }
    await admin.query(moved, [shared, before]);
    expect((await friendView()).body.specimens[0].variegationEvents).toEqual(EVENTS);
  });

  it("US-VAR-07 'Everything private' and a private plant show no event at all", async () => {
    const profile = (await call(subA, "GET", "/account/profile")).body;
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: true });
    expect((await friendView()).body.specimens).toEqual([]);
    expect((await preview()).body.specimens).toEqual([]);
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: false });
    expect((await share(shared, "private")).status).toBe(200);
    for (const r of [await friendView(), await preview()]) {
      expect(r.body.specimens).toEqual([]);
      expectNothingPrivate(r.body, "after private");
    }
    expect((await share(shared, "friends")).status).toBe(200);
    expect((await share(unshared, "private")).status).toBe(200);
    expect((await friendView()).body.specimens[0].variegationEvents).toEqual(EVENTS);
  });
});
