import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, openFixturePool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";
import { reminderOccasionsFor } from "./index";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// TE-07: the central "Today" list through the API (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: setup, cleanup (QG-D1)
const run = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `today-${randomUUID()}`;
const subB = `today-${randomUUID()}`;
const subC = `today-${randomUUID()}`; // the account of the variegation cases (US-VAR-08)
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
): Promise<Response> {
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
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const species: Record<string, string> = {};
const items = async (sub: string) =>
  (await call(sub, "GET", "/today?timeZone=Europe/Berlin")).body["items"] as {
    kind: string;
    specimenId: string;
    nextAction: string;
    target: string;
  }[];

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool, clock: () => NOW });
  for (const sub of [subA, subB]) {
    const s = await call(sub, "POST", "/species", {
      latinName: `Heute${run}${sub === subA ? "a" : "b"} test`,
      germanName: `Heute ${run} ${sub === subA ? "a" : "b"}`,
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    species[sub] = s.body["id"] as string;
  }
});
afterAll(async () => {
  await admin.query(
    "delete from specimen where account_id in (select id from account where subject = any($1))",
    [[subA, subB, subC]],
  );
  await admin.query(
    `delete from species where id in (select object_id from review_case
       where account_id in (select id from account where subject = any($1)))`,
    [[subA, subB, subC]],
  );
  await admin.query("delete from account where subject = any($1)", [[subA, subB, subC]]);
  await pool.end();
  await admin.end();
});

describe("TE-07 GET /today", () => {
  it("TE-07 without token: 401", async () => {
    expect((await call(null, "GET", "/today?timeZone=Europe/Berlin")).status).toBe(401);
  });

  it("TE-07 an unknown time zone: 400 input.invalid", async () => {
    const r = await call(subA, "GET", "/today?timeZone=Mars/Olympus");
    expect(r).toMatchObject({ status: 400, body: { error: { code: "input.invalid" } } });
  });

  it("TE-07 an account without specimens gets an empty list with today's local date", async () => {
    const r = await call(subB, "GET", "/today?timeZone=Europe/Berlin");
    expect(r).toMatchObject({ status: 200, body: { date: "2026-10-03", items: [], upcoming: 0 } });
  });

  it("TE-07 US-BEH-02 US-BES-08 lists an overdue treatment and an incomplete specimen, each with its action", async () => {
    const created = await call(subA, "POST", "/specimens", {
      speciesId: species[subA],
      marker: "heute",
      timeZone: "Europe/Berlin",
    });
    const id = created.body["id"] as string;
    await call(subA, "POST", "/treatments", {
      specimenIds: [id],
      reason: "Wollläuse",
      date: "2026-10-01",
    });
    const own = await items(subA);
    expect(own.map((i) => i.kind)).toEqual(["treatment_overdue", "specimen_incomplete"]);
    expect(own.every((i) => i.specimenId === id && i.nextAction.length > 0)).toBe(true);
    expect(own.map((i) => i.target)).toEqual(["treatments", "hints"]);
  });

  it("TE-07 P-04 another account sees nothing of it", async () => {
    expect(await items(subB)).toEqual([]);
  });
});

describe("US-QS-04 deviations in GET /today", () => {
  it("US-QS-04 an etiolated last measurement and a zone below the buffer appear with their action", async () => {
    const created = await call(subB, "POST", "/specimens", {
      speciesId: species[subB],
      marker: "vergeilt",
      timeZone: "Europe/Berlin",
    });
    const id = created.body["id"] as string;
    const stubbed = createApp({
      reviewer,
      pool,
      clock: () => NOW,
      measurements: {
        forSpecimens: async (_u, ids) =>
          new Map(
            ids.map((i) => {
              const last = {
                date: "2026-10-01",
                value: 9,
                quality: "etiolated" as const,
                note: null,
              };
              return [i, { last, photo: null }] as const;
            }),
          ),
      },
      zoneStock: { stock: async () => [{ zoneId: "z3", name: "Lampe 3", count: 0 }] },
    });
    const res = await stubbed.request("/today?timeZone=Europe/Berlin", {
      headers: { authorization: `Bearer valid:${subB}` },
    });
    const body = (await res.json()) as {
      items: { kind: string; specimenId: string | null; target: string }[];
    };
    expect(body.items.filter((i) => i.kind !== "specimen_incomplete")).toEqual([
      expect.objectContaining({
        kind: "measurement_etiolated",
        specimenId: id,
        target: "measurements",
      }),
      expect.objectContaining({ kind: "buffer_low", specimenId: null, target: "wishlist" }),
    ]);
  });
});

describe("US-WUN-02 US-ENT-07 Discover from the buffer items of GET /today", () => {
  it("US-WUN-02 a warned zone with an undecided species carries discoverZone, a zone without one does not", async () => {
    const zones = [2, 3].map((n) => ({ zoneId: `z${n}`, name: `Lampe ${n}`, count: 0 }));
    const stubbed = createApp({
      reviewer,
      pool,
      clock: () => NOW,
      zoneStock: { stock: async () => zones, discoverable: async () => [3] },
    });
    const res = await stubbed.request("/today?timeZone=Europe/Berlin", {
      headers: { authorization: `Bearer valid:${subA}` },
    });
    const body = (await res.json()) as {
      items: { id: string; kind: string; discoverZone?: number }[];
    };
    const buffer = body.items.filter((i) => i.kind === "buffer_low");
    expect(buffer.map((i) => [i.id, i.discoverZone])).toEqual([
      ["buffer:z2", undefined],
      ["buffer:z3", 3],
    ]);
    expect(buffer[0]).not.toHaveProperty("discoverZone");
  });
});

describe("US-VAR-08 variegation warnings in GET /today and on the variegation read", () => {
  const events = (plant: string) => `/specimens/${plant}/variegation-events`;
  const log = async (plant: string, date: string) => {
    const r = await call(subC, "POST", events(plant), {
      type: "reverted_green_leaf",
      date,
      timeZone: "Europe/Berlin",
    });
    expect(r.status).toBe(201);
    return r.body["id"] as string;
  };
  const warned = async (sub: string) =>
    (await items(sub)).filter((i) => i.kind === "variegation_warning");
  const onRead = async (plant: string) =>
    (await call(subC, "GET", events(plant))).body["warning"] as {
      risks: { kind: string }[];
    } | null;
  let plant = "";
  let last = "";

  beforeAll(async () => {
    const name = `Warnung${run} variabilis 'Albo'`;
    const made = await call(subC, "POST", "/species", {
      latinName: name,
      germanName: name,
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    const specimen = await call(subC, "POST", "/specimens", {
      speciesId: made.body["id"],
      timeZone: "Europe/Berlin",
    });
    plant = specimen.body["id"] as string;
    await log(plant, "2026-09-21");
    await log(plant, "2026-09-22");
    last = await log(plant, "2026-09-23");
  });

  it("US-VAR-08 three green leaves in a row warn in both places, with the source, for this keeper only", async () => {
    expect(await warned(subC)).toEqual([
      expect.objectContaining({
        specimenId: plant,
        target: "variegation",
        sources: [expect.objectContaining({ url: "https://www.rhs.org.uk/problems/reversion" })],
      }),
    ]);
    expect((await onRead(plant))?.risks.map((r) => r.kind)).toEqual(["green_leaves"]);
    expect(await warned(subB)).toEqual([]);
    expect((await call(subB, "GET", events(plant))).status).toBe(404);
  });

  it("US-VAR-08 US-ACH-08 calm mode does not hide the warning", async () => {
    const calm = (calmMode: boolean) =>
      call(subC, "PUT", "/achievements/settings/calm-mode", { calmMode });
    expect((await calm(true)).body).toEqual({ calmMode: true });
    expect(await warned(subC)).toHaveLength(1);
    expect(await onRead(plant)).not.toBeNull();
    await calm(false);
  });

  it("US-VAR-08 a warning is no occasion of a reminder or push (FR-MON-03)", async () => {
    await call(subC, "POST", "/treatments", {
      specimenIds: [plant],
      reason: "Wollläuse",
      date: "2026-10-01",
    });
    const account = await admin.query<{ id: string }>("select id from account where subject = $1", [
      subC,
    ]);
    const source = reminderOccasionsFor(pool, {
      measurements: { forSpecimens: async () => new Map() },
      zoneStock: { stock: async () => [] },
    });
    const occasions = await source.occasions(account.rows[0]?.id ?? "", "Europe/Berlin", NOW);
    expect(occasions.map((o) => o.occasion)).toContain("treatment");
    expect(occasions.filter((o) => o.id.startsWith("variegation"))).toEqual([]);
  });

  it("US-VAR-08 correcting and removing an event changes both places", async () => {
    const change = (type: string) =>
      call(subC, "PUT", `${events(plant)}/${last}`, {
        timeZone: "Europe/Berlin",
        date: "2026-09-23",
        type,
        note: null,
        confirmed: true,
      });
    expect((await change("half_moon_leaf")).status).toBe(200);
    expect([await warned(subC), await onRead(plant)]).toEqual([[], null]);
    expect((await change("reverted_green_leaf")).status).toBe(200);
    expect(await warned(subC)).toHaveLength(1);
    await call(subC, "DELETE", `${events(plant)}/${last}`, { confirmed: true });
    expect([await warned(subC), await onRead(plant)]).toEqual([[], null]);
    await log(plant, "2026-09-23");
  });

  it("US-VAR-08 US-ONB-09 with the keeper switch off there is no warning in either place", async () => {
    const set = (enabled: boolean) =>
      call(subC, "PUT", "/onboarding/switches/variegation", { enabled, timeZone: "Europe/Berlin" });
    expect((await set(false)).status).toBe(200);
    expect([await warned(subC), await onRead(plant)]).toEqual([[], null]);
    expect((await set(true)).status).toBe(200);
    expect(await warned(subC)).toHaveLength(1);
  });

  it("US-VAR-08 an archived plant has no warning in either place", async () => {
    await call(subC, "POST", `/specimens/${plant}/archive`, {
      reason: "eingegangen",
      timeZone: "Europe/Berlin",
    });
    expect([await warned(subC), await onRead(plant)]).toEqual([[], null]);
  });
});
