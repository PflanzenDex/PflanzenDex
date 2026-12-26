import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, openFixturePool } from "@pflanzendex/db";
import { createApp } from "../app";

// US-LIC-05: locations and light zones via the API (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: setup, cleanup and cross-tenant observation (QG-D1)
const subA = `licht-${randomUUID()}`;
const subB = `licht-${randomUUID()}`;
const subC = `licht-${randomUUID()}`;
type TokenVerifier = NonNullable<NonNullable<Parameters<typeof createApp>[0]>["reviewer"]>;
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

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool });
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [[subA, subB, subC]]);
  await pool.end();
  await admin.end();
});

describe("US-LIC-05 sign-in and input", () => {
  it.each([
    ["GET", "/light-zones"],
    ["POST", "/light-zones"],
    ["GET", "/locations"],
    ["GET", "/hints"],
  ])("%s %s without token: 401", async (method, path) => {
    expect((await call(null, method, path, method === "POST" ? {} : undefined)).status).toBe(401);
  });

  it("without Idempotency-Key: 400 with a stable error code", async () => {
    const r = await call(subA, "POST", "/light-zones", { name: "X", luxCeiling: 1 }, null);
    expect(r).toMatchObject({
      status: 400,
      body: { error: { code: "idempotency.key_missing" } },
    });
  });

  it("invalid input: 400 with the affected fields", async () => {
    const r = await call(subA, "POST", "/light-zones", { name: "", luxCeiling: -5 });
    expect(r.status).toBe(400);
    expect(r.body["error"].details.map((d: { field: string }) => d.field)).toEqual([
      "name",
      "luxCeiling",
    ]);
  });
});

describe("US-LIC-05 manage light zones and locations", () => {
  it("creates zone and locations, renames and keeps the assignment", async () => {
    const z = await call(subA, "POST", "/light-zones", {
      name: "Regal oben",
      luxCeiling: 15000,
      ppfd: 300,
    });
    expect(z.status).toBe(201);
    const s = await call(subA, "POST", "/locations", {
      name: "Fensterbank",
      lightZoneId: z.body["id"],
      kind: "indoor",
    });
    expect(s.status).toBe(201);
    const around = await call(subA, "PUT", `/light-zones/${z.body["id"]}`, {
      name: "Unterholz",
      luxCeiling: 12000,
    });
    expect(around).toMatchObject({
      status: 200,
      body: { id: z.body["id"], name: "Unterholz", ppfd: null },
    });
    const list = await call(subA, "GET", "/locations");
    expect(list.body["locations"]).toEqual([
      { id: s.body["id"], name: "Fensterbank", lightZoneId: z.body["id"], kind: "indoor" },
    ]);
  });

  it("the same Idempotency-Key creates nothing twice", async () => {
    const key = randomUUID();
    const a = await call(subA, "POST", "/light-zones", { name: "Einmalig", luxCeiling: 5000 }, key);
    const b = await call(subA, "POST", "/light-zones", { name: "Einmalig", luxCeiling: 5000 }, key);
    expect(b).toEqual(a);
    const names = (await call(subA, "GET", "/light-zones")).body["zones"].map(
      (x: { name: string }) => x.name,
    );
    expect(names.filter((n: string) => n === "Einmalig")).toHaveLength(1);
  });

  it("duplicate name: 409", async () => {
    await call(subA, "POST", "/locations", { name: "Doppelt", kind: "indoor" });
    const r = await call(subA, "POST", "/locations", { name: "doppelt", kind: "outdoor" });
    expect(r).toMatchObject({ status: 409, body: { error: { code: "location.name_taken" } } });
  });

  it("deleting a zone is rejected and names the using locations; afterwards it works", async () => {
    const z = await call(subA, "POST", "/light-zones", { name: "Belegt", luxCeiling: 5000 });
    const s = await call(subA, "POST", "/locations", {
      name: "Auf Belegt",
      lightZoneId: z.body["id"],
      kind: "indoor",
    });
    const rejected = await call(subA, "DELETE", `/light-zones/${z.body["id"]}`);
    expect(rejected).toMatchObject({
      status: 409,
      body: { error: { code: "light_zone.in_use" } },
    });
    expect(rejected.body["error"].data).toEqual([
      { kind: "location", id: s.body["id"], name: "Auf Belegt" },
    ]);
    await call(subA, "PUT", `/locations/${s.body["id"]}`, {
      name: "Auf Belegt",
      lightZoneId: null,
      kind: "indoor",
    });
    expect((await call(subA, "DELETE", `/light-zones/${z.body["id"]}`)).status).toBe(200);
  });

  it("locations without a zone appear in the hints", async () => {
    await call(subB, "POST", "/locations", { name: "Balkon", kind: "outdoor" });
    const r = await call(subB, "GET", "/hints");
    expect(r.body["hints"]).toEqual([
      expect.objectContaining({
        kind: "location_without_zone",
        text: expect.stringContaining("Balkon"),
      }),
    ]);
  });

  it("the default creates four lamps, a second time it is rejected", async () => {
    const r = await call(subB, "POST", "/light-zones/defaults");
    expect(r.status).toBe(201);
    expect(r.body["zones"].map((z: { name: string }) => z.name)).toEqual([
      "Zone 1 · Stecklingslicht",
      "Zone 2",
      "Zone 3",
      "Zone 4",
    ]);
    const again = await call(subB, "POST", "/light-zones/defaults");
    expect(again).toMatchObject({
      status: 409,
      body: { error: { code: "light_zone.not_empty" } },
    });
  });
});

describe("US-LIC-05 · F-0187 the order of the zones follows their lux ceiling", () => {
  const names = async (sub: string) =>
    ((await call(sub, "GET", "/light-zones")).body["zones"] as { name: string }[]).map(
      (z) => z.name,
    );

  it("US-LIC-05 · F-0187 a zone without an order stands after the cutting light and before the next higher limit; the others keep their values", async () => {
    await call(subC, "POST", "/light-zones/defaults");
    const r = await call(subC, "POST", "/light-zones", { name: "Probe Zone", luxCeiling: 300 });
    expect(r.status).toBe(201);
    expect(await names(subC)).toEqual([
      "Zone 1 · Stecklingslicht",
      "Probe Zone",
      "Zone 2",
      "Zone 3",
      "Zone 4",
    ]);
    const zones = (await call(subC, "GET", "/light-zones")).body["zones"] as {
      name: string;
      luxCeiling: number;
      ppfd: number | null;
    }[];
    expect(zones.map((z) => [z.name, z.luxCeiling, z.ppfd])).toEqual([
      ["Zone 1 · Stecklingslicht", 1500, 36],
      ["Probe Zone", 300, null],
      ["Zone 2", 15000, 300],
      ["Zone 3", 100000, 1600],
      ["Zone 4", 110000, 2000],
    ]);
  });

  it("US-LIC-05 · F-0187 a change of the limit moves the zone, a change of the name does not", async () => {
    const zones = (await call(subC, "GET", "/light-zones")).body["zones"] as {
      id: string;
      name: string;
      luxCeiling: number;
      ppfd: number | null;
    }[];
    const probe = zones.find((z) => z.name === "Probe Zone");
    expect(probe).toBeDefined();
    const put = (name: string, luxCeiling: number) =>
      call(subC, "PUT", `/light-zones/${probe?.id}`, {
        name,
        luxCeiling,
        ppfd: null,
        sortOrder: null,
      });
    expect((await put("Probe Zone neu", 300)).status).toBe(200);
    expect((await names(subC))[1]).toBe("Probe Zone neu");
    expect((await put("Probe Zone neu", 200_000)).status).toBe(200);
    expect(await names(subC)).toEqual([
      "Zone 1 · Stecklingslicht",
      "Zone 2",
      "Zone 3",
      "Zone 4",
      "Probe Zone neu",
    ]);
  });

  it("US-LIC-05 · Q-122 the undo of a delete (a create with the old order) gives the zone its place back", async () => {
    const zones = (await call(subC, "GET", "/light-zones")).body["zones"] as {
      id: string;
      name: string;
      luxCeiling: number;
      ppfd: number | null;
      sortOrder: number;
    }[];
    const before = await names(subC);
    const gone = zones.find((z) => z.name === "Zone 3");
    expect(gone).toBeDefined();
    expect((await call(subC, "DELETE", `/light-zones/${gone?.id}`)).status).toBe(200);
    expect(await names(subC)).not.toContain("Zone 3");
    const back = await call(subC, "POST", "/light-zones", {
      name: gone?.name,
      luxCeiling: gone?.luxCeiling,
      ppfd: gone?.ppfd,
      sortOrder: gone?.sortOrder,
    });
    expect(back.status).toBe(201);
    expect(await names(subC)).toEqual(before);
  });
});

describe("US-LIC-05 tenant isolation via the API (P-04)", () => {
  it("foreign zones and locations are invisible, unchangeable and not assignable", async () => {
    const z = await call(subA, "POST", "/light-zones", { name: "Privat A", luxCeiling: 1000 });
    const s = await call(subA, "POST", "/locations", { name: "Privat A Platz", kind: "indoor" });
    const viewB = await call(subB, "GET", "/light-zones");
    expect(JSON.stringify(viewB.body)).not.toContain("Privat A");
    expect(
      (await call(subB, "PUT", `/light-zones/${z.body["id"]}`, { name: "Weg", luxCeiling: 1 }))
        .status,
    ).toBe(404);
    expect((await call(subB, "DELETE", `/light-zones/${z.body["id"]}`)).status).toBe(404);
    expect(
      (await call(subB, "PUT", `/locations/${s.body["id"]}`, { name: "Weg", kind: "indoor" }))
        .status,
    ).toBe(404);
    const assign = await call(subB, "POST", "/locations", {
      name: "Klau",
      lightZoneId: z.body["id"],
      kind: "indoor",
    });
    expect(assign).toMatchObject({
      status: 404,
      body: { error: { code: "light_zone.not_found" } },
    });
  });
});

describe("US-LIC-06 · Q-103 mark a light zone as daylight via the API", () => {
  const zoneOf = async (sub: string, id: unknown) =>
    ((await call(sub, "GET", "/light-zones")).body["zones"] as Record<string, unknown>[]).find(
      (z) => z["id"] === id,
    );

  it("US-LIC-06 a new zone is no daylight zone unless asked; the read shows the mark", async () => {
    const plain = await call(subA, "POST", "/light-zones", { name: "Tag Aus", luxCeiling: 3000 });
    expect(plain.status).toBe(201);
    expect(plain.body["daylight"]).toBe(false);
    const day = await call(subA, "POST", "/light-zones", {
      name: "Tag Ein",
      luxCeiling: 9000,
      daylight: true,
    });
    expect(day.status).toBe(201);
    expect(day.body["daylight"]).toBe(true);
    expect(await zoneOf(subA, plain.body["id"])).toMatchObject({ daylight: false });
    expect(await zoneOf(subA, day.body["id"])).toMatchObject({ daylight: true });
  });

  it("US-LIC-06 an update sets and clears the mark; an update without the value keeps it", async () => {
    const made = await call(subA, "POST", "/light-zones", {
      name: "Tag Wechsel",
      luxCeiling: 4000,
    });
    const id = made.body["id"];
    const on = await call(subA, "PUT", `/light-zones/${id}`, {
      name: "Tag Wechsel",
      luxCeiling: 4000,
      daylight: true,
    });
    expect(on).toMatchObject({ status: 200, body: { daylight: true } });
    const renamed = await call(subA, "PUT", `/light-zones/${id}`, {
      name: "Tag Wechsel 2",
      luxCeiling: 4000,
    });
    expect(renamed).toMatchObject({ status: 200, body: { name: "Tag Wechsel 2", daylight: true } });
    expect(await zoneOf(subA, id)).toMatchObject({ daylight: true });
    const off = await call(subA, "PUT", `/light-zones/${id}`, {
      name: "Tag Wechsel 2",
      luxCeiling: 4000,
      daylight: false,
    });
    expect(off).toMatchObject({ status: 200, body: { daylight: false } });
    expect(await zoneOf(subA, id)).toMatchObject({ daylight: false });
  });

  it.each([["ja"], [1], ["true"], [{}]])(
    "US-LIC-06 a value that is no yes or no (%j) is refused with 400 and the field; nothing is written",
    async (bad) => {
      const made = await call(subA, "POST", "/light-zones", {
        name: `Tag Bad ${randomUUID()}`,
        luxCeiling: 5000,
      });
      const id = made.body["id"];
      const post = await call(subA, "POST", "/light-zones", {
        name: `Tag Bad2 ${randomUUID()}`,
        luxCeiling: 5000,
        daylight: bad,
      });
      expect(post.status).toBe(400);
      expect(post.body["error"]).toMatchObject({ code: "input.invalid" });
      expect(post.body["error"].details.map((d: { field: string }) => d.field)).toEqual([
        "daylight",
      ]);
      const put = await call(subA, "PUT", `/light-zones/${id}`, {
        name: made.body["name"],
        luxCeiling: 5000,
        daylight: bad,
      });
      expect(put.status).toBe(400);
      expect(put.body["error"].details.map((d: { field: string }) => d.field)).toEqual([
        "daylight",
      ]);
      expect(await zoneOf(subA, id)).toMatchObject({ daylight: false });
    },
  );

  it("US-LIC-06 · Q-122 the undo of a delete (a create with the old mark) gives the mark back", async () => {
    const sub = `licht-${randomUUID()}`;
    const made = await call(sub, "POST", "/light-zones", {
      name: "Fensterbank",
      luxCeiling: 8000,
      ppfd: 90,
      daylight: true,
    });
    expect((await call(sub, "DELETE", `/light-zones/${made.body["id"]}`)).status).toBe(200);
    const back = await call(sub, "POST", "/light-zones", {
      name: "Fensterbank",
      luxCeiling: 8000,
      ppfd: 90,
      sortOrder: made.body["sortOrder"],
      daylight: true,
    });
    expect(back).toMatchObject({ status: 201, body: { name: "Fensterbank", daylight: true } });
    await admin.query("delete from account where subject = $1", [sub]);
  });

  it("US-LIC-06, P-04 a foreign account neither sees, nor sets, nor clears the mark", async () => {
    const z = await call(subA, "POST", "/light-zones", {
      name: "Tag Privat A",
      luxCeiling: 6000,
      daylight: true,
    });
    const id = z.body["id"];
    const viewB = await call(subB, "GET", "/light-zones");
    expect(JSON.stringify(viewB.body)).not.toContain("Tag Privat A");
    const put = await call(subB, "PUT", `/light-zones/${id}`, {
      name: "Tag Privat A",
      luxCeiling: 6000,
      daylight: false,
    });
    expect(put).toMatchObject({ status: 404, body: { error: { code: "light_zone.not_found" } } });
    expect(await zoneOf(subA, id)).toMatchObject({ daylight: true });
    const own = await call(subB, "POST", "/light-zones", {
      name: "Tag Privat B",
      luxCeiling: 6000,
    });
    expect(own.body["daylight"]).toBe(false);
    expect(await zoneOf(subA, id)).toMatchObject({ name: "Tag Privat A", daylight: true });
  });
});

describe("US-ONB-02 default location and removing locations", () => {
  const sub = `licht-${randomUUID()}`;
  const other = `licht-${randomUUID()}`;
  afterAll(async () => {
    await admin.query("delete from account where subject = any($1)", [[sub, other]]);
  });

  it("the default location Zuhause stands under the second lamp; a second call is refused", async () => {
    await call(sub, "POST", "/light-zones/defaults", {});
    const r = await call(sub, "POST", "/locations/defaults", {});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: "Zuhause", kind: "indoor" });
    const zones = (await call(sub, "GET", "/light-zones")).body["zones"];
    expect(r.body["lightZoneId"]).toBe(zones[1].id);
    const again = await call(sub, "POST", "/locations/defaults", {});
    expect(again).toMatchObject({ status: 409, body: { error: { code: "location.not_empty" } } });
  });

  it("the default is a normal row: an unused location can be removed, a used one cannot", async () => {
    const list = (await call(sub, "GET", "/locations")).body["locations"];
    const home = list[0];
    const species = await call(sub, "POST", "/species", {
      latinName: `Onbus ${randomUUID()
        .replace(/[0-9-]/g, "")
        .slice(0, 8)}`,
      germanName: "Testpflanze",
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    const made = await call(sub, "POST", "/specimens", {
      speciesId: species.body["id"],
      locationId: home.id,
      timeZone: "Europe/Berlin",
    });
    expect(made).toMatchObject({ status: 201 });
    const refused = await call(sub, "DELETE", `/locations/${home.id}`);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "location.in_use" } } });
    const spare = await call(sub, "POST", "/locations", { name: "Leer", kind: "indoor" });
    expect((await call(sub, "DELETE", `/locations/${spare.body["id"]}`)).status).toBe(200);
    expect((await call(sub, "DELETE", `/locations/${spare.body["id"]}`)).status).toBe(404);
  });

  it("another account cannot remove a location (P-04)", async () => {
    const mine = await call(sub, "POST", "/locations", { name: "Privat", kind: "indoor" });
    expect((await call(other, "DELETE", `/locations/${mine.body["id"]}`)).status).toBe(404);
    expect((await call(sub, "GET", "/locations")).body["locations"]).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "Privat" })]),
    );
  });
});

describe("US-LIC-05 delete a location: the refusal and the read name what stands there", () => {
  const sub = `licht-${randomUUID()}`;
  const other = `licht-${randomUUID()}`;
  let speciesId = "";
  afterAll(async () => {
    await admin.query("delete from account where subject = any($1)", [[sub, other]]);
  });
  const place = async (name: string) =>
    (await call(sub, "POST", "/locations", { name, kind: "indoor" })).body["id"] as string;
  const plant = async (locationId: string) =>
    (
      await call(sub, "POST", "/specimens", {
        speciesId,
        marker: `Topf ${randomUUID().slice(0, 8)}`,
        locationId,
        timeZone: "Europe/Berlin",
      })
    ).body["id"] as string;

  it("without token: 401", async () => {
    expect((await call(null, "GET", `/locations/${randomUUID()}/users`)).status).toBe(401);
  });

  it("a location with plants is refused with the plants as data; nothing is deleted", async () => {
    const species = await call(sub, "POST", "/species", {
      latinName: `Lokus ${randomUUID()
        .replace(/[0-9-]/g, "")
        .slice(0, 8)}`,
      germanName: "Standortpflanze",
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    speciesId = species.body["id"];
    const bad = await place("Bad");
    const first = await plant(bad);
    const second = await plant(bad);

    const refused = await call(sub, "DELETE", `/locations/${bad}`);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "location.in_use" } } });
    const data = refused.body["error"].data as { kind: string; id: string }[];
    expect(data.map((u) => u.kind)).toEqual(["specimen", "specimen"]);
    expect(data.map((u) => u.id).sort()).toEqual([first, second].sort());
    expect(
      (await call(sub, "GET", "/locations")).body["locations"].map((l: { id: string }) => l.id),
    ).toContain(bad);
  });

  it("GET /locations/:id/users names the plants, an empty location has none, a foreign one is unknown (P-04)", async () => {
    const bad = (await call(sub, "GET", "/locations")).body["locations"].find(
      (l: { name: string }) => l.name === "Bad",
    ).id;
    const read = await call(sub, "GET", `/locations/${bad}/users`);
    expect(read.status).toBe(200);
    expect(read.body["users"].map((u: { kind: string }) => u.kind)).toEqual([
      "specimen",
      "specimen",
    ]);
    const empty = await place("Leer-LIC05");
    expect((await call(sub, "GET", `/locations/${empty}/users`)).body).toEqual({ users: [] });
    const foreign = await call(other, "GET", `/locations/${bad}/users`);
    expect(foreign).toMatchObject({ status: 404, body: { error: { code: "location.not_found" } } });
    const unknown = await call(sub, "GET", `/locations/${randomUUID()}/users`);
    expect(unknown.status).toBe(404);
  });

  it("a sensor at the location is refused too, with the sensor as data (P-10); free again, it is deleted", async () => {
    const spot = await place("Sensorplatz-LIC05");
    const sensor = (await call(sub, "POST", "/equipment", { type: "Sensor", name: "Feuchte" }))
      .body["equipment"].id as string;
    await call(sub, "POST", `/equipment/${sensor}/sensor-target`, { locationId: spot });
    const refused = await call(sub, "DELETE", `/locations/${spot}`);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "location.in_use" } } });
    expect(refused.body["error"].data).toEqual([
      { kind: "equipment", id: sensor, name: "Feuchte" },
    ]);
    await call(sub, "POST", `/equipment/${sensor}/sensor-target`, {});
    expect((await call(sub, "DELETE", `/locations/${spot}`)).status).toBe(200);
  });
});

describe("US-LIC-05 · issue 1917 GET /light-zones/:id/users names who uses a zone before the delete", () => {
  const sub = `licht-${randomUUID()}`;
  const other = `licht-${randomUUID()}`;
  afterAll(async () => {
    await admin.query("delete from account where subject = any($1)", [[sub, other]]);
  });
  const zoneOf = async (name: string) =>
    (await call(sub, "POST", "/light-zones", { name, luxCeiling: 5000 })).body["id"] as string;

  it("without token: 401", async () => {
    expect((await call(null, "GET", `/light-zones/${randomUUID()}/users`)).status).toBe(401);
  });

  it("an unused zone has no users; a location that stands in it is named; the delete agrees with the read", async () => {
    const free = await zoneOf("Frei-1917");
    expect(await call(sub, "GET", `/light-zones/${free}/users`)).toMatchObject({
      status: 200,
      body: { users: [] },
    });
    const used = await zoneOf("Belegt-1917");
    const place = await call(sub, "POST", "/locations", {
      name: "Auf Belegt 1917",
      lightZoneId: used,
      kind: "indoor",
    });
    const read = await call(sub, "GET", `/light-zones/${used}/users`);
    expect(read.status).toBe(200);
    expect(read.body["users"]).toEqual([
      { kind: "location", id: place.body["id"], name: "Auf Belegt 1917" },
    ]);
    const refused = await call(sub, "DELETE", `/light-zones/${used}`);
    expect(refused.status).toBe(409);
    expect(refused.body["error"].data).toEqual(read.body["users"]);
    expect(
      (await call(sub, "GET", "/light-zones")).body["zones"].map((z: { id: string }) => z.id),
    ).toContain(used);
  });

  it("a foreign zone answers 404 exactly like an unknown id (P-04)", async () => {
    const mine = await zoneOf("Privat-1917");
    const foreign = await call(other, "GET", `/light-zones/${mine}/users`);
    const unknown = await call(other, "GET", `/light-zones/${randomUUID()}/users`);
    expect(foreign).toMatchObject({
      status: 404,
      body: { error: { code: "light_zone.not_found" } },
    });
    expect(unknown).toMatchObject({ status: 404, body: foreign.body });
    expect(JSON.stringify(foreign.body)).not.toContain("Privat-1917");
  });
});

describe("US-LIC-05 archived plants do not block a location delete (owner decision 2026-12-13)", () => {
  const sub = `licht-${randomUUID()}`;
  const other = `licht-${randomUUID()}`;
  let speciesId = "";
  afterAll(async () => {
    await admin.query("delete from account where subject = any($1)", [[sub, other]]);
  });
  beforeAll(async () => {
    const species = await call(sub, "POST", "/species", {
      latinName: `Archivus ${randomUUID()
        .replace(/[0-9-]/g, "")
        .slice(0, 8)}`,
      germanName: "Archivpflanze",
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    speciesId = species.body["id"];
  });
  const place = async (name: string, sender = sub) =>
    (await call(sender, "POST", "/locations", { name, kind: "indoor" })).body["id"] as string;
  const plant = async (locationId: string, archived: boolean) => {
    const id = (
      await call(sub, "POST", "/specimens", {
        speciesId,
        marker: `Topf ${randomUUID().slice(0, 8)}`,
        locationId,
        timeZone: "Europe/Berlin",
      })
    ).body["id"] as string;
    if (archived)
      await call(sub, "POST", `/specimens/${id}/archive`, {
        timeZone: "Europe/Berlin",
        reason: "eingegangen",
      });
    return id;
  };
  const locationOf = async (id: string) =>
    (await call(sub, "GET", `/specimens/${id}`)).body["locationId"] as string | null;

  it("US-LIC-05 a location with only archived plants is deleted; they lose it and the answer names them", async () => {
    const attic = await place("Dach-LIC05");
    const gone = await plant(attic, true);
    const r = await call(sub, "DELETE", `/locations/${attic}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: attic, released: [{ kind: "specimen", id: gone }] });
    expect(await locationOf(gone)).toBeNull();
    const kept = (await call(sub, "GET", `/specimens/${gone}`)).body;
    expect(kept).toMatchObject({ status: "archived", archivedReason: "eingegangen" });
  });

  it("US-LIC-05 an active plant refuses; the data names the active plants only, nothing is released", async () => {
    const hall = await place("Flur-LIC05");
    const gone = await plant(hall, true);
    const active = await plant(hall, false);
    const refused = await call(sub, "DELETE", `/locations/${hall}`);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "location.in_use" } } });
    expect(refused.body["error"].data.map((u: { id: string }) => u.id)).toEqual([active]);
    expect(await locationOf(gone)).toBe(hall);
    const users = await call(sub, "GET", `/locations/${hall}/users`);
    expect(users.body["users"].map((u: { id: string }) => u.id)).toEqual([active]);
  });

  it("US-LIC-05 the undo gives the new location back to the released plants; a plant placed since stays", async () => {
    const attic = await place("Dach-Undo-LIC05");
    const gone = await plant(attic, true);
    const moved = await plant(attic, true);
    const released = (await call(sub, "DELETE", `/locations/${attic}`)).body["released"];
    expect(released.map((u: { id: string }) => u.id).sort()).toEqual([gone, moved].sort());
    const elsewhere = await place("Anders-LIC05");
    await call(sub, "POST", `/specimens/${moved}/restore`, {});
    await call(sub, "POST", `/specimens/${moved}/location`, { locationId: elsewhere });
    const fresh = await place("Dach-Undo-LIC05");
    const r = await call(sub, "POST", "/specimens/reattach-location", {
      locationId: fresh,
      specimenIds: [gone, moved],
    });
    expect(r).toMatchObject({ status: 200, body: { reattached: [gone] } });
    expect(await locationOf(gone)).toBe(fresh);
    expect(await locationOf(moved)).toBe(elsewhere);
  });

  it("US-LIC-05, P-04 reattach: no token 401, a foreign location 404, a foreign plant stays untouched, bad input 400", async () => {
    const mine = await place("Annas-LIC05");
    const gone = await plant(mine, true);
    await call(sub, "DELETE", `/locations/${mine}`);
    const bens = await place("Bens-LIC05", other);
    const body = { locationId: bens, specimenIds: [gone] };
    expect((await call(null, "POST", "/specimens/reattach-location", body)).status).toBe(401);
    const foreign = await call(sub, "POST", "/specimens/reattach-location", body);
    expect(foreign).toMatchObject({ status: 404, body: { error: { code: "location.not_found" } } });
    const stranger = await call(other, "POST", "/specimens/reattach-location", body);
    expect(stranger).toMatchObject({ status: 200, body: { reattached: [] } });
    expect(await locationOf(gone)).toBeNull();
    const empty = await call(sub, "POST", "/specimens/reattach-location", {
      locationId: bens,
      specimenIds: [],
    });
    expect(empty).toMatchObject({ status: 400, body: { error: { code: "input.invalid" } } });
  });
});

describe("US-LIC-01 derive the zone of the species", () => {
  const query = (lux: number | string, level: number | string, soft = false) =>
    `/light-zones/derivation?lightDemandLux=${lux}&standardLevel=${level}${soft ? "&softLeaf=true" : ""}`;

  it("without token: 401", async () => {
    expect((await call(null, "GET", query(15000, 2))).status).toBe(401);
  });

  it("derives the zone from lux need, default level and the zones of the account", async () => {
    const sub = `licht-${randomUUID()}`;
    await call(sub, "POST", "/light-zones/defaults", {});
    const r = await call(sub, "GET", query(15000, 2));
    expect(r).toMatchObject({
      status: 200,
      body: { kind: "zone", level: 2, zone: { name: "Zone 2" }, reason: "standard" },
    });
    expect((await call(sub, "GET", query(100000, 2, true))).body).toMatchObject({
      zone: { name: "Zone 2" },
      reason: "soft_leaf",
    });
    await admin.query("delete from account where subject = $1", [sub]);
  });

  it("Konto ohne Zonen: Zone unbekannt statt geraten; fremde Zonen bleiben unsichtbar (P-04)", async () => {
    const empty = `licht-${randomUUID()}`;
    const r = await call(empty, "GET", query(15000, 2));
    expect(r).toMatchObject({ status: 200, body: { kind: "unknown" } });
    await admin.query("delete from account where subject = $1", [empty]);
  });

  it("invalid input: 400 with the affected fields", async () => {
    const r = await call(subA, "GET", query("abc", 1));
    expect(r.status).toBe(400);
    expect(r.body["error"].details.map((d: { field: string }) => d.field)).toEqual([
      "lightDemandLux",
      "standardLevel",
    ]);
  });
});
