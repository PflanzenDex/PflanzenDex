import { randomUUID } from "node:crypto";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "../app";
import { reminderOccasionsFor } from "./index";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-MON-05: watering by interval without a sensor (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: account ids and cleanup (QG-D1)
const run = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `wat-${randomUUID()}`;
const subB = `wat-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, s] = token.split(":");
  return kind === "valid"
    ? { sub: s, email: `${s}@example.test`, name: "Test", email_verified: true }
    : null;
};
// 2026-10-03 in Berlin: the day the plants are caught.
let now = new Date("2026-10-03T10:00:00Z");
let app: ReturnType<typeof createApp>;
let account = "";
let plant = "";
let noInterval = "";
let cutting = "";
type Response = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(sub: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "idempotency-key": randomUUID(),
  };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) } as Response;
}
const due = async (sub = subA) =>
  ((await call(sub, "GET", "/watering/due?timeZone=Europe/Berlin")).body["due"] as {
    specimenId: string;
    daysSince: number;
    lastWateredOn: string | null;
  }[]) ?? [];
const species = async (name: string, extra = {}) =>
  (
    await call(subA, "POST", "/species", {
      latinName: `${name}${run} test`,
      germanName: `${name} ${run}`,
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
      ...extra,
    })
  ).body["id"] as string;
const specimen = async (speciesId: string, marker: string, extra = {}) =>
  (
    await call(subA, "POST", "/specimens", {
      speciesId,
      marker,
      timeZone: "Europe/Berlin",
      ...extra,
    })
  ).body["id"] as string;
const at = (day: string) => {
  now = new Date(`${day}T10:00:00Z`);
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool, clock: () => now });
  await call(subA, "PUT", "/account/profile", {
    displayName: "Gießen",
    timeZone: "Europe/Berlin",
    everythingPrivate: false,
    noRecommendations: false,
    notifications: {},
    replenishBuffer: null,
    rarityConsent: null,
    positionThresholds: null,
  });
  account = (await admin.query("select id from account where subject = $1", [subA])).rows[0].id;
  const sunny = await species("Gießen", { dormancyFrom: "11-01", dormancyUntil: "03-15" });
  const plain = await species("Ohne");
  await call(subA, "PUT", `/care-profiles/${sunny}`, {
    wateringGrowthDays: 7,
    wateringDormancyDays: 21,
  });
  plant = await specimen(sunny, "gießen");
  noInterval = await specimen(plain, "ohne");
  cutting = await specimen(sunny, "steckling", { status: "cutting" });
  await call(subB, "PUT", "/account/profile", {
    displayName: "Ben",
    timeZone: "Europe/Berlin",
    everythingPrivate: false,
    noRecommendations: false,
    notifications: {},
    replenishBuffer: null,
    rarityConsent: null,
    positionThresholds: null,
  });
});
afterAll(async () => {
  await admin.query("delete from specimen where account_id = $1", [account]);
  await admin.query("delete from care_profile where account_id = $1", [account]);
  await admin.query(
    `delete from species where id in (select object_id from review_case where account_id = $1)`,
    [account],
  );
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await Promise.all([pool.end(), admin.end()]);
});

describe("US-MON-05 watering by interval", () => {
  it("US-MON-05 answers 401 without a token", async () => {
    expect((await call(null, "GET", "/watering/due?timeZone=UTC")).status).toBe(401);
    expect((await call(null, "POST", "/watering", {})).status).toBe(401);
  });

  it("US-MON-05 refuses a missing time zone with 400", async () => {
    expect((await call(subA, "GET", "/watering/due")).status).toBe(400);
  });

  it("US-MON-05 is due only after the interval of the phase from the catch date; cutting and plant without interval never (P-08)", async () => {
    at("2026-10-09");
    expect(await due()).toEqual([]);
    at("2026-10-10");
    const list = await due();
    expect(list.map((d) => d.specimenId)).toEqual([plant]);
    expect(list[0]).toMatchObject({ daysSince: 7, lastWateredOn: null });
    expect(list.map((d) => d.specimenId)).not.toContain(noInterval);
    expect(list.map((d) => d.specimenId)).not.toContain(cutting);
  });

  it("US-MON-05 the reminder contains the same plant (FR-MON-03) and says the next action", async () => {
    at("2026-10-10");
    const source = reminderOccasionsFor(pool, {
      measurements: { forSpecimens: async () => new Map() },
      zoneStock: { stock: async () => [] },
    });
    const o = (await source.occasions(account, "Europe/Berlin", now)).find(
      (i) => i.id === `watering:${plant}`,
    );
    expect(o).toMatchObject({ occasion: "watering" });
    expect(o?.nextAction).toContain("als gegossen ein");
  });

  it("US-MON-05 'watered' writes a log entry for today, the plant is no longer due, and a repeat writes once", async () => {
    at("2026-10-10");
    const first = await call(subA, "POST", "/watering", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(first).toMatchObject({
      status: 200,
      body: { date: "2026-10-10", created: 1, createdSpecimenIds: [plant] },
    });
    expect(
      (await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" }))
        .body,
    ).toMatchObject({ created: 0, createdSpecimenIds: [] });
    expect(await due()).toEqual([]);
    at("2026-10-16");
    expect(await due()).toEqual([]);
    at("2026-10-17");
    expect((await due())[0]).toMatchObject({ specimenId: plant, lastWateredOn: "2026-10-10" });
  });

  it("US-MON-05 in the dormancy phase the longer interval of that phase counts", async () => {
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    at("2026-10-17"); // growth: 7 days after the entry of 2026-10-17 is not yet due
    at("2026-11-08"); // dormancy since 1 November: 22 days after 2026-10-17
    expect((await due()).map((d) => d.specimenId)).toEqual([plant]);
    at("2026-11-06"); // dormancy: only 20 days, interval is 21
    expect(await due()).toEqual([]);
  });

  it("US-MON-05 several specimens in one step; an unknown one stops the step; a foreign account sees nothing (P-04)", async () => {
    at("2026-11-08");
    const many = await call(subA, "POST", "/watering", {
      specimenIds: [plant, noInterval],
      timeZone: "Europe/Berlin",
    });
    expect(many).toMatchObject({ status: 200, body: { created: 2 } });
    const unknown = await call(subA, "POST", "/watering", {
      specimenIds: [plant, randomUUID()],
      timeZone: "Europe/Berlin",
    });
    expect(unknown).toMatchObject({ status: 404, body: { error: { code: "specimen.not_found" } } });
    const foreign = await call(subB, "POST", "/watering", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(foreign).toMatchObject({ status: 404, body: { error: { code: "specimen.not_found" } } });
    expect(await due(subB)).toEqual([]);
  });
});

describe("US-QS-32 undo of Gegossen (POST /watering/unwater)", () => {
  it("US-QS-32 the answer names the plants with a new entry, so the undo takes back exactly those", async () => {
    at("2026-11-20");
    const zone = { timeZone: "Europe/Berlin" };
    await call(subA, "POST", "/watering", { specimenIds: [plant], ...zone });
    const both = await call(subA, "POST", "/watering", {
      specimenIds: [plant, noInterval],
      ...zone,
    });
    expect(both.body).toMatchObject({ created: 1, createdSpecimenIds: [noInterval] });
    const undone = await call(subA, "POST", "/watering/unwater", {
      specimenIds: both.body["createdSpecimenIds"],
      ...zone,
    });
    expect(undone.body).toMatchObject({ removed: 1 });
    const earlier = await call(subA, "GET", `/specimens/${plant}/watering`);
    expect(earlier.body["lastWateredOn"]).toBe("2026-11-20");
  });

  it("US-QS-32 without token: 401", async () => {
    expect((await call(null, "POST", "/watering/unwater", {})).status).toBe(401);
  });

  it("US-QS-32 undoes today's 'watered' in one step: removed 1, a repeat removes nothing (idempotent)", async () => {
    at("2026-12-01");
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    const undone = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(undone).toMatchObject({ status: 200, body: { date: "2026-12-01", removed: 1 } });
    const again = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(again).toMatchObject({ status: 200, body: { removed: 0 } });
  });

  it("US-QS-32 P-04 a foreign account's specimen is not found, and the entry of the owner stays", async () => {
    at("2026-12-02");
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    const foreign = await call(subB, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(foreign).toMatchObject({
      status: 404,
      body: { error: { code: "specimen.not_found" } },
    });
    const own = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(own).toMatchObject({ status: 200, body: { removed: 1 } });
  });

  it("US-MON-05 UW-4 a request with an own and a foreign specimen is refused as a whole: the own entry stays", async () => {
    at("2026-12-03");
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    const mixed = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant, randomUUID()],
      timeZone: "Europe/Berlin",
    });
    expect(mixed).toMatchObject({ status: 404, body: { error: { code: "specimen.not_found" } } });
    const own = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(own).toMatchObject({ status: 200, body: { removed: 1 } });
  });

  it("US-MON-05 UW-6 the same Idempotency-Key gives the same answer, and a later entry of the day stays", async () => {
    at("2026-12-04");
    const key = randomUUID();
    const send = async () => {
      const res = await app.request("/watering/unwater", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": key,
          authorization: `Bearer valid:${subA}`,
        },
        body: JSON.stringify({ specimenIds: [plant], timeZone: "Europe/Berlin" }),
      });
      return { status: res.status, body: await res.json() };
    };
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    const first = await send();
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    const repeat = await send();
    expect(first).toMatchObject({ status: 200, body: { removed: 1 } });
    expect(repeat).toEqual(first);
    const left = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
    });
    expect(left.body["removed"]).toBe(1);
  });

  it("US-QS-32 an unknown time zone is invalid input (400) and nothing is removed", async () => {
    const r = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Mars/Olympus",
    });
    expect(r).toMatchObject({ status: 400, body: { error: { code: "input.invalid" } } });
  });
});

describe("US-QS-32 the undo takes the date of the write (POST /watering/unwater with date)", () => {
  it("US-QS-32 yesterday's date is accepted: the write made before midnight is taken back", async () => {
    at("2026-12-05");
    await call(subA, "POST", "/watering", { specimenIds: [plant], timeZone: "Europe/Berlin" });
    at("2026-12-06");
    const undone = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
      date: "2026-12-05",
    });
    expect(undone).toMatchObject({ status: 200, body: { date: "2026-12-05", removed: 1 } });
  });

  it("US-QS-32 a date two days back is refused as input.invalid (400)", async () => {
    at("2026-12-07");
    const r = await call(subA, "POST", "/watering/unwater", {
      specimenIds: [plant],
      timeZone: "Europe/Berlin",
      date: "2026-12-04",
    });
    expect(r).toMatchObject({ status: 400, body: { error: { code: "input.invalid" } } });
  });
});

describe("US-MON-05 WL-2 WL-3 the plan of the page Gießen (GET /watering/plan)", () => {
  type PlanRow = {
    specimenId: string;
    name: string;
    marker: string | null;
    speciesName: string | null;
    speciesLatinName: string | null;
    photo: { url: string } | null;
    intervalDays: number;
    lastWateredOn: string | null;
    daysSince: number;
    inDays: number;
  };
  const plan = async (sub = subA, zone = "Europe/Berlin") =>
    await call(sub, "GET", `/watering/plan?timeZone=${zone}`);
  const rowsOf = async (sub = subA) => (await plan(sub)).body["rows"] as PlanRow[];
  let first = "";
  let second = "";
  let weekly = "";

  beforeAll(async () => {
    at("2027-03-01");
    const every14 = await species("Plan", {});
    await call(subA, "PUT", `/care-profiles/${every14}`, { wateringGrowthDays: 14 });
    first = await specimen(every14, "erste");
    second = await specimen(every14, "zweite");
    const every7 = await species("Woche", {});
    await call(subA, "PUT", `/care-profiles/${every7}`, { wateringGrowthDays: 7 });
    weekly = await specimen(every7, "wöchentlich");
  });

  it("US-MON-05 WL-2 answers 401 without a token and 400 without a time zone", async () => {
    expect((await call(null, "GET", "/watering/plan?timeZone=UTC")).status).toBe(401);
    expect((await call(subA, "GET", "/watering/plan")).status).toBe(400);
    expect((await call(subA, "GET", "/watering/plan?timeZone=Mars/Olympus")).status).toBe(400);
  });

  it("US-MON-05 WL-2 lists the plants due now or within 7 days, and none further out, without an interval or a cutting (P-08)", async () => {
    at("2027-03-01");
    const rows = await rowsOf();
    const mine = rows.filter((r) => [first, second, weekly].includes(r.specimenId));
    // The weekly plant is 7 days away, the two plants with 14 days are not listed yet.
    expect(mine.map((r) => [r.specimenId, r.inDays])).toEqual([[weekly, 7]]);
    expect(rows.map((r) => r.specimenId)).not.toContain(noInterval);
    expect(rows.map((r) => r.specimenId)).not.toContain(cutting);
  });

  it("US-MON-05 WL-2 a plant that is 8 days away is not listed, and it is on the day it is 7 days away", async () => {
    at("2027-03-07");
    const idsOf = async () => (await rowsOf()).map((r) => r.specimenId);
    expect(await idsOf()).toContain(weekly);
    expect(await idsOf()).not.toContain(first);
    at("2027-03-08");
    const mine = (await rowsOf()).filter((r) => [first, second, weekly].includes(r.specimenId));
    expect(mine.map((r) => r.inDays)).toEqual([0, 7, 7]);
    expect(mine[0]?.specimenId).toBe(weekly);
  });

  it("US-MON-05 WL-3 a row carries the own name, the species and no photo yet; the plan has the due rows of the due list", async () => {
    at("2027-03-20");
    const rows = await rowsOf();
    const row = rows.find((r) => r.specimenId === first);
    expect(row).toMatchObject({
      marker: "erste",
      photo: null,
      intervalDays: 14,
      lastWateredOn: null,
      daysSince: 19,
      inDays: -5,
    });
    expect(row?.speciesName).toContain("Plan");
    expect(row?.speciesLatinName).toContain("test");
    const dueIds = (await due()).map((d) => d.specimenId);
    expect(rows.filter((r) => r.inDays <= 0).map((r) => r.specimenId)).toEqual(dueIds);
  });

  it("US-MON-05 WL-2 after 'watered' a plant with a long interval leaves the list; one with up to 7 days is later again", async () => {
    at("2027-03-20");
    await call(subA, "POST", "/watering", {
      specimenIds: [first, weekly],
      timeZone: "Europe/Berlin",
    });
    const rows = await rowsOf();
    // 14 days away: not listed. 7 days away: listed under "Später", behind the plant that is still overdue.
    expect(rows.map((r) => r.specimenId)).not.toContain(first);
    expect(rows.find((r) => r.specimenId === weekly)).toMatchObject({
      lastWateredOn: "2027-03-20",
      daysSince: 0,
      inDays: 7,
    });
    const order = rows.map((r) => r.specimenId);
    expect(order.indexOf(second)).toBeLessThan(order.indexOf(weekly));
    // The plant is no longer due: the list of the due plants leaves it out as well.
    expect((await due()).map((d) => d.specimenId)).not.toContain(first);
  });

  it("US-MON-05 WL-3 P-04 a foreign account sees none of these plants", async () => {
    expect(await rowsOf(subB)).toEqual([]);
  });

  it("US-MON-05 WL-3 the photo of the latest measurement is the row's thumbnail", async () => {
    const stubbed = createApp({
      reviewer,
      pool,
      clock: () => now,
      measurements: {
        forSpecimens: async (_u, ids) =>
          new Map(
            ids.map((i) => [
              i,
              {
                last: { date: "2027-03-10", value: 9, quality: "healthy" as const, note: null },
                photo: { url: `/photos/${i}`, date: "2027-03-10" },
              },
            ]),
          ),
      },
      zoneStock: { stock: async () => [] },
    });
    const res = await stubbed.request("/watering/plan?timeZone=Europe/Berlin", {
      headers: { authorization: `Bearer valid:${subA}` },
    });
    const rows = ((await res.json()) as { rows: PlanRow[] }).rows;
    expect(rows.find((r) => r.specimenId === second)?.photo).toEqual({ url: `/photos/${second}` });
  });
});

// US-QS-32 (issue 3124): the page of a plant asks for its latest watering on every opening.
describe("US-MON-05 · US-QS-32 the last watering of one plant", () => {
  const read = (sub: string | null, id: string) => call(sub, "GET", `/specimens/${id}/watering`);
  const water = (id: string) =>
    call(subA, "POST", "/watering", { specimenIds: [id], timeZone: "Europe/Berlin" });
  let asked = "";

  beforeAll(async () => {
    asked = await specimen(await species("Zuletzt"), "zuletzt");
  });

  it("US-MON-05 answers 401 without a token", async () => {
    expect((await read(null, asked)).status).toBe(401);
  });

  it("US-MON-05 is null without an entry and the day of the latest entry after watering (P-08)", async () => {
    at("2027-06-01");
    expect(await read(subA, asked)).toEqual({ status: 200, body: { lastWateredOn: null } });
    await water(asked);
    at("2027-06-04");
    await water(asked);
    at("2027-06-09");
    expect(await read(subA, asked)).toEqual({ status: 200, body: { lastWateredOn: "2027-06-04" } });
  });

  it("US-MON-05 shows the server's entry again after the undo took today's away (US-QS-32)", async () => {
    at("2027-06-10");
    await water(asked);
    expect((await read(subA, asked)).body["lastWateredOn"]).toBe("2027-06-10");
    await call(subA, "POST", "/watering/unwater", {
      specimenIds: [asked],
      timeZone: "Europe/Berlin",
    });
    expect((await read(subA, asked)).body["lastWateredOn"]).toBe("2027-06-04");
  });

  it("US-MON-05 gives another account no date: 404 specimen.not_found, like an unknown id (P-04)", async () => {
    for (const [sub, id] of [
      [subB, asked],
      [subA, randomUUID()],
      [subA, "not-an-id"],
    ] as const) {
      const answer = await read(sub, id);
      expect(answer).toMatchObject({
        status: 404,
        body: { error: { code: "specimen.not_found" } },
      });
      expect(JSON.stringify(answer.body)).not.toContain("2027-06");
    }
  });
});

describe("US-BES-20 Gegossen for several plants (POST /watering/batch)", () => {
  const batch = (sub: string | null, specimenIds: string[], extra: object = {}) =>
    call(sub, "POST", "/watering/batch", { specimenIds, timeZone: "Europe/Berlin", ...extra });
  let shelf: [string, string] = ["", ""];
  let gone = "";

  beforeAll(async () => {
    const speciesId = await species("Regal");
    shelf = [await specimen(speciesId, "regal a"), await specimen(speciesId, "regal b")];
    gone = await specimen(speciesId, "regal weg");
    await call(subA, "POST", `/specimens/${gone}/archive`, {
      reason: "eingegangen",
      timeZone: "UTC",
    });
  });

  it("US-BES-20 answers 401 without a token", async () => {
    expect((await batch(null, shelf)).status).toBe(401);
  });

  it("US-BES-20 a write without the Idempotency-Key is refused with 400 idempotency.key_missing", async () => {
    const res = await app.request("/watering/batch", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer valid:${subA}` },
      body: JSON.stringify({ specimenIds: shelf, timeZone: "Europe/Berlin" }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "idempotency.key_missing" } });
  });

  it("US-BES-20 P-10 saves the own active plants and names each other one with its code", async () => {
    at("2027-07-01");
    const unknown = randomUUID();
    const r = await batch(subA, [...shelf, gone, unknown]);
    expect(r).toEqual({
      status: 200,
      body: {
        date: "2027-07-01",
        specimens: shelf,
        createdSpecimenIds: shelf,
        refused: [
          { specimenId: gone, code: "specimen.archived" },
          { specimenId: unknown, code: "specimen.not_found" },
        ],
      },
    });
    expect((await call(subA, "GET", `/specimens/${shelf[0]}/watering`)).body).toEqual({
      lastWateredOn: "2027-07-01",
    });
  });

  it("US-BES-20 P-04 another account gets every plant refused as unknown and writes nothing", async () => {
    at("2027-07-02");
    expect((await batch(subB, [shelf[0]])).body).toMatchObject({
      specimens: [],
      refused: [{ specimenId: shelf[0], code: "specimen.not_found" }],
    });
    expect((await call(subA, "GET", `/specimens/${shelf[0]}/watering`)).body).toEqual({
      lastWateredOn: "2027-07-01",
    });
  });

  it("US-BES-20 · US-QS-32 UW-8 the undo of createdSpecimenIds keeps the earlier entry of the day", async () => {
    at("2027-07-03");
    await batch(subA, [shelf[0]]);
    const again = await batch(subA, shelf);
    expect(again.body["createdSpecimenIds"]).toEqual([shelf[1]]);
    const undone = await call(subA, "POST", "/watering/unwater", {
      specimenIds: again.body["createdSpecimenIds"],
      timeZone: "Europe/Berlin",
      date: again.body["date"],
    });
    expect(undone.body).toMatchObject({ removed: 1 });
    expect((await call(subA, "GET", `/specimens/${shelf[0]}/watering`)).body).toEqual({
      lastWateredOn: "2027-07-03",
    });
    expect((await call(subA, "GET", `/specimens/${shelf[1]}/watering`)).body).toEqual({
      lastWateredOn: "2027-07-01",
    });
  });

  it("US-BES-20 P-12 with the batch switch off the batch write is refused, the single one and its undo are not", async () => {
    at("2027-07-05");
    const toggle = (enabled: boolean) =>
      call(subA, "PUT", "/onboarding/switches/batch_actions", {
        enabled,
        timeZone: "Europe/Berlin",
      });
    await toggle(false);
    expect(await batch(subA, shelf)).toMatchObject({
      status: 409,
      body: { error: { code: "onboarding.keeper_off" } },
    });
    expect((await call(subA, "GET", `/specimens/${shelf[0]}/watering`)).body).not.toEqual({
      lastWateredOn: "2027-07-05",
    });
    const single = { specimenIds: [shelf[0]], timeZone: "Europe/Berlin" };
    expect((await call(subA, "POST", "/watering", single)).status).toBe(200);
    expect((await call(subA, "POST", "/watering/unwater", single)).status).toBe(200);
    await toggle(true);
    expect((await batch(subA, [shelf[0]])).status).toBe(200);
  });

  it("US-BES-20 more than 100 plants are refused with 400 and nothing is written", async () => {
    const many = [...shelf, ...Array.from({ length: 99 }, () => randomUUID())];
    expect(await batch(subA, many)).toMatchObject({
      status: 400,
      body: { error: { code: "input.invalid" } },
    });
  });
});
