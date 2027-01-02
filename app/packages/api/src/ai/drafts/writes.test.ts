import { randomUUID } from "node:crypto";
import { NO_FEATURES, SPECIMEN_WRITES } from "@pflanzendex/core";
import { DraftsPostgres, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import {
  ai,
  clientApp,
  DRAFT,
  NOW,
  web,
  WRITE,
  type ClientApp,
  type Json,
} from "./client-writes-test-helpers";

// US-KI-14: keeping the specimens through the MCP write tools (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
let app: ClientApp;
const tag = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `ki14-${randomUUID()}`;
const subB = `ki14-${randomUUID()}`;
const subD = `ki14-${randomUUID()}`;
const TZ = "Europe/Berlin";
const call: ClientApp["call"] = (...args) => app.call(...args);
const tool: ClientApp["tool"] = (...args) => app.tool(...args);
const specimen = async (sub: string, id: string) =>
  (await call(web(sub), "GET", `/specimens/${id}`)).body;
const count = async (sub: string) =>
  (await call(web(sub), "GET", "/specimens/count")).body["count"];

/** One account: an own species proposal, two zones, two locations and one marked specimen "blau". */
async function collection(sub: string, who: string) {
  const species = await call(web(sub), "POST", "/species", {
    latinName: `Kiwrite${tag}${who} vera`,
    germanName: `Schreibprobe ${tag} ${who}`,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
  });
  const zone = (name: string) =>
    call(web(sub), "POST", "/light-zones", { name, luxCeiling: 30000 });
  const bright = (await zone(`Hell ${who}`)).body;
  const shade = (await zone(`Schatten ${who}`)).body;
  const place = (name: string, z: Json) =>
    call(web(sub), "POST", "/locations", { name, kind: "indoor", lightZoneId: z["id"] });
  const shelf = (await place(`Regal ${who}`, bright)).body;
  const sill = (await place(`Fenster ${who}`, shade)).body;
  const blue = (
    await call(web(sub), "POST", "/specimens", {
      speciesId: species.body["id"],
      locationId: shelf["id"],
      marker: "blau",
      timeZone: TZ,
    })
  ).body;
  return { species: species.body, bright, shade, shelf, sill, blue };
}
let A: Awaited<ReturnType<typeof collection>>;
let B: Awaited<ReturnType<typeof collection>>;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = clientApp(pool);
  for (const sub of [subA, subB, subD]) await call(web(sub), "GET", "/account");
  A = await collection(subA, "anna");
  B = await collection(subB, "bernd");
  await app.allow(subA, "write");
  await app.allow(subB, "write");
  await app.allow(subD, "drafts");
});
afterAll(async () => {
  const subs = [[subA, subB, subD]];
  const mine = "(select id from account where subject = any($1))";
  await admin.query(`delete from care_profile where account_id in ${mine}`, subs);
  await admin.query(`delete from specimen where account_id in ${mine}`, subs);
  await admin.query(
    `delete from species where id in (select object_id from review_case where account_id in ${mine})`,
    subs,
  );
  await admin.query("delete from account where subject = any($1)", subs);
  await pool.end();
  await admin.end();
});

const speciesName = (who: string) => `Kiwrite${tag}${who} vera`;
const nameOf = (who: string, marker: string) => `Schreibprobe ${tag} ${who} – ${marker}`;

describe("US-KI-14 keep the specimens through the AI client", () => {
  it("US-KI-14 create_specimen by names runs at once and shows the new specimen; private notes never reach it (FR-KI-22)", async () => {
    const before = await count(subA);
    const r = await tool(subA, "create_specimen", {
      species: speciesName("anna"),
      location: `Regal anna`,
      marker: "rot",
      timeZone: TZ,
    });
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({ mode: "written", operation: "specimen.create", before: null });
    expect(r.body["after"]).toMatchObject({ marker: "rot", location: { name: "Regal anna" } });
    expect(await count(subA)).toBe(before + 1);
    // A direct call with notes: the create tool declares no notes, so the field is refused by name and nothing is written (US-QS-32, P-10).
    const direct = await call(ai(subA), "POST", "/mcp/specimens", {
      species: A.species["id"],
      marker: "gruen",
      timeZone: TZ,
      notes: "geheim",
    });
    expect(direct.status).toBe(400);
    expect(direct.body["error"]).toMatchObject({
      code: "input.invalid",
      details: [{ field: "notes", code: "input.invalid" }],
    });
    expect(JSON.stringify(direct.body)).not.toContain("geheim");
    expect(await count(subA)).toBe(before + 1);
  });

  it("US-KI-14 marker, catch date, location, light zone, repot and restore by name, each with before and after", async () => {
    const blue = nameOf("anna", "blau");
    const marked = await tool(subA, "set_specimen_marker", { specimen: blue, marker: "lila" });
    expect(marked.body).toMatchObject({ before: { marker: "blau" }, after: { marker: "lila" } });
    const lila = nameOf("anna", "lila");
    const date = await tool(subA, "correct_catch_date", {
      specimen: lila,
      catchDate: "2026-10-01",
      timeZone: TZ,
    });
    expect(date.body["after"]).toMatchObject({ caughtAt: "2026-10-01" });
    const moved = await tool(subA, "set_specimen_location", {
      specimen: lila,
      location: "Fenster anna",
    });
    expect(moved.body).toMatchObject({
      before: { location: { name: "Regal anna" } },
      after: { location: { name: "Fenster anna" } },
    });
    const zoned = await tool(subA, "set_specimen_light_zone", {
      specimen: lila,
      lightZone: "Hell anna",
    });
    expect(zoned.body["after"]["lightZone"]).toMatchObject({ name: "Hell anna" });
    const cleared = await tool(subA, "set_specimen_light_zone", {
      specimen: lila,
      lightZone: null,
    });
    expect(cleared.body["after"]["lightZone"]).toMatchObject({ name: "Schatten anna" });
    const repot = await tool(subA, "repot_specimen", {
      specimen: lila,
      date: "2026-11-01",
      timeZone: TZ,
    });
    expect(repot.error).toBe(false);
    expect(repot.body["operation"]).toBe("specimen.repot_with_pot");
    await call(web(subA), "POST", `/specimens/${A.blue["id"]}/archive`, {
      timeZone: TZ,
      reason: "Test",
    });
    const back = await tool(subA, "restore_specimen", { specimen: lila });
    expect(back.body).toMatchObject({
      before: { status: "archived" },
      after: { archivedAt: null },
    });
  });

  it("US-KI-14 errors are the form's codes: a future catch date, an ambiguous name, an unknown location", async () => {
    const future = await tool(subA, "correct_catch_date", {
      specimen: A.blue["id"],
      catchDate: "2099-01-01",
      timeZone: TZ,
    });
    expect(future.body["error"]["code"]).toBe("specimen.caught_in_future");
    const app = await call(web(subA), "POST", `/specimens/${A.blue["id"]}/catch-date`, {
      catchDate: "2099-01-01",
      timeZone: TZ,
    });
    expect(app.body["error"]["code"]).toBe("specimen.caught_in_future");
    const ambiguous = await tool(subA, "set_specimen_marker", {
      specimen: `Schreibprobe ${tag} anna`,
      marker: "x",
    });
    expect(ambiguous.body["error"]["code"]).toBe("ai.reference_ambiguous");
    const none = await tool(subA, "set_specimen_location", {
      specimen: A.blue["id"],
      location: "Keller",
    });
    expect(none.body["error"]).toMatchObject({
      code: "location.not_found",
      data: { nearest: expect.any(Array) },
    });
  });

  it("US-KI-14 with 'create drafts' only a draft arises with a step-up request; adopting it runs the operation", async () => {
    const d = await collection(subD, "dora");
    const before = await count(subD);
    const r = await tool(
      subD,
      "set_specimen_marker",
      { specimen: d.blue["id"], marker: "gelb" },
      DRAFT,
    );
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({ mode: "draft", stepUp: { right: "write", scope: WRITE } });
    expect((await specimen(subD, d.blue["id"]))["marker"]).toBe("blau");
    const created = await tool(
      subD,
      "create_specimen",
      { species: speciesName("dora"), marker: "neu", timeZone: TZ },
      DRAFT,
    );
    expect(created.body["mode"]).toBe("draft");
    expect(await count(subD)).toBe(before);
    // US-KI-14 issue 3233: the inbox names the species of the drafted new plant.
    const inbox = await call(web(subD), "GET", "/ai/drafts");
    const listed = inbox.body["drafts"].find((x: Json) => x["id"] === created.body["draft"]["id"]);
    expect(listed["speciesName"]).toBe(`Schreibprobe ${tag} dora`);
    expect(listed["speciesLatinName"]).toContain(tag);
    const adopt = await call(web(subD), "POST", `/ai/drafts/${r.body["draft"]["id"]}/adopt`, {});
    expect(adopt.status).toBe(200);
    expect((await specimen(subD, d.blue["id"]))["marker"]).toBe("gelb");
  });

  it("US-KI-14 with 'read' only nothing is written: 403 with the scope to request (KI-R8)", async () => {
    const r = await call(ai(subA, "pflanzen:read"), "POST", "/mcp/specimens", {
      species: A.species["id"],
      timeZone: TZ,
    });
    expect(r.status).toBe(403);
  });

  it("FR-KI-19 every write is logged with the operation and ids, refusals with their code, never content", async () => {
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"] as Json[];
    const effects = log
      .filter((e) => e["operation"] === "set_specimen_marker")
      .map((e) => e["effect"]);
    expect(effects).toContain(`written: specimen.mark ${A.blue["id"]}`);
    expect(effects).toContain("refused: ai.reference_ambiguous");
    expect(JSON.stringify(log)).not.toContain("lila");
  });

  it("US-DEV-06 while 'ai' is off the write routes answer 404", async () => {
    const before = app;
    app = clientApp(pool, { features: NO_FEATURES });
    try {
      expect(
        (await call(ai(subA), "POST", "/mcp/specimens", { species: A.species["id"], timeZone: TZ }))
          .status,
      ).toBe(404);
    } finally {
      app = before;
    }
  });
});

describe("FR-KI-14 the tool and the app route run the same operation", () => {
  // The idempotency key is kept per operation: a tool call with the key of an app call is that call's repeat.
  it("FR-KI-14 create_specimen repeats the app's specimen.create (same key, one specimen)", async () => {
    const key = randomUUID();
    const input = {
      speciesId: A.species["id"],
      locationId: A.shelf["id"],
      marker: "same",
      timeZone: TZ,
    };
    const appCall = await call(web(subA), "POST", "/specimens", input, key);
    const n = await count(subA);
    const r = await tool(subA, "create_specimen", {
      species: A.species["id"],
      location: A.shelf["id"],
      marker: "same",
      timeZone: TZ,
      idempotencyKey: key,
    });
    expect(r.body["result"]["id"]).toBe(appCall.body["id"]);
    expect(await count(subA)).toBe(n);
  });

  it("FR-KI-14 marker, catch date, location, light zone, repot and restore: the tool with the app's key changes nothing", async () => {
    const s = A.blue["id"];
    const path = (p: string) => `/specimens/${s}/${p}`;
    const cases: [string, string, Json, Json, Json][] = [
      ["set_specimen_marker", "marker", { marker: "eins" }, { marker: "zwei" }, { marker: "eins" }],
      [
        "correct_catch_date",
        "catch-date",
        { catchDate: "2026-09-01", timeZone: TZ },
        { catchDate: "2026-09-02", timeZone: TZ },
        { catchDate: "2026-09-01", timeZone: TZ },
      ],
      [
        "set_specimen_location",
        "location",
        { locationId: A.sill["id"] },
        { locationId: A.shelf["id"] },
        { location: A.sill["id"] },
      ],
      [
        "set_specimen_light_zone",
        "light-zone",
        { lightZoneId: A.bright["id"] },
        { lightZoneId: null },
        { lightZone: A.bright["id"] },
      ],
      [
        "repot_specimen",
        "repot",
        { date: "2026-10-20", timeZone: TZ, potId: null },
        { date: "2026-10-21", timeZone: TZ, potId: null },
        { date: "2026-10-20", timeZone: TZ, potId: null },
      ],
    ];
    for (const [name, p, first, second, args] of cases) {
      const key = randomUUID();
      expect((await call(web(subA), "POST", path(p), first, key)).status).toBeLessThan(300);
      expect((await call(web(subA), "POST", path(p), second)).status).toBeLessThan(300);
      const after = await specimen(subA, s);
      const r = await tool(subA, name, { specimen: s, ...args, idempotencyKey: key });
      expect(r.error, name).toBe(false);
      expect(await specimen(subA, s), name).toEqual(after);
    }
    const key = randomUUID();
    await call(web(subA), "POST", path("archive"), { timeZone: TZ, reason: "Test" });
    await call(web(subA), "POST", path("restore"), {}, key);
    await call(web(subA), "POST", path("archive"), { timeZone: TZ, reason: "Test" });
    const r = await tool(subA, "restore_specimen", { specimen: s, idempotencyKey: key });
    expect(r.error).toBe(false);
    expect((await specimen(subA, s))["status"]).toBe("archived");
    await call(web(subA), "POST", path("restore"), {});
  });
});

describe("US-KI-14 measurements and watering through the AI client", () => {
  // The name follows the marker (the marker cases above change it), so the case reads the name as it is now.
  const currentName = async (sub: string, id: string) => (await specimen(sub, id))["name"];

  it("US-WAC-01 record_measurement by name runs at once; before is empty, after is the row, the app's list shows it", async () => {
    const r = await tool(subA, "record_measurement", {
      specimen: await currentName(subA, A.blue["id"]),
      timeZone: TZ,
      date: "2026-11-01",
      value: 12.5,
      quality: "healthy",
      note: "frisch",
    });
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({
      mode: "written",
      operation: "measurement.record",
      before: null,
      after: { value: 12.5, quality: "healthy", date: "2026-11-01" },
    });
    const list = await call(web(subA), "GET", `/specimens/${A.blue["id"]}/measurements`);
    expect(list.body["measurements"].map((m: Json) => m["value"])).toContain(12.5);
  });

  it("FR-KI-14 record_measurement with the app's key repeats the app's measurement.record; the route answers 201 for a new one", async () => {
    const key = randomUUID();
    const input = { timeZone: TZ, date: "2026-11-02", value: 7.5 };
    const appCall = await call(
      web(subA),
      "POST",
      `/specimens/${A.blue["id"]}/measurements`,
      input,
      key,
    );
    expect(appCall.status).toBe(201);
    const r = await tool(subA, "record_measurement", {
      specimen: A.blue["id"],
      ...input,
      idempotencyKey: key,
    });
    expect(r.body["after"]["id"]).toBe(appCall.body["id"]);
    const measured = await call(web(subA), "GET", `/specimens/${A.blue["id"]}/measurements`);
    expect(measured.body["measurements"].filter((m: Json) => m["value"] === 7.5)).toHaveLength(1);
    const direct = await call(ai(subA), "POST", `/mcp/specimens/${A.blue["id"]}/measurements`, {
      timeZone: TZ,
      value: 4,
    });
    expect(direct.status).toBe(201);
  });

  it("US-MON-05 record_watering by names waters several at once; before and after show the last watering per specimen", async () => {
    const second = await call(web(subA), "POST", "/specimens", {
      speciesId: A.species["id"],
      locationId: A.shelf["id"],
      marker: "giesskanne",
      timeZone: TZ,
    });
    const r = await tool(subA, "record_watering", {
      specimens: [await currentName(subA, A.blue["id"]), second.body["id"]],
      timeZone: TZ,
    });
    expect(r.error).toBe(false);
    expect(r.body["operation"]).toBe("monitoring.water");
    expect(r.body["after"].map((w: Json) => [w["specimenId"], w["lastWateredOn"]])).toEqual([
      [A.blue["id"], "2026-11-02"],
      [second.body["id"], "2026-11-02"],
    ]);
    // US-QS-32: the AI client reads which plants got a new entry, as the app does.
    expect(r.body["result"]["createdSpecimenIds"]).toEqual([A.blue["id"], second.body["id"]]);
  });

  it("FR-KI-14 record_watering with the app's key repeats the app's monitoring.water; the answer is the same", async () => {
    const key = randomUUID();
    const appCall = await call(
      web(subA),
      "POST",
      "/watering",
      { specimenIds: [A.blue["id"]], timeZone: TZ },
      key,
    );
    expect(appCall.status).toBe(200);
    const r = await tool(subA, "record_watering", {
      specimens: [A.blue["id"]],
      timeZone: TZ,
      idempotencyKey: key,
    });
    expect(r.body["result"]).toEqual(appCall.body);
  });

  it("US-KI-14 with 'create drafts' a measurement and a watering become drafts, nothing is written, adopting runs the operation", async () => {
    const d = await collection(subD, "dina");
    // The day is given here: the AI routes read their own clock, while the operation of the adoption runs on the
    // pinned one; the rule for a missing day is in write-call.test.ts (today's local date at delivery).
    const m = await tool(
      subD,
      "record_measurement",
      { specimen: d.blue["id"], timeZone: TZ, date: "2026-11-02", value: 9 },
      DRAFT,
    );
    expect(m.body).toMatchObject({ mode: "draft", stepUp: { right: "write", scope: WRITE } });
    const w = await tool(
      subD,
      "record_watering",
      { specimens: [d.blue["id"]], timeZone: TZ },
      DRAFT,
    );
    expect(w.body["mode"]).toBe("draft");
    const before = await call(web(subD), "GET", `/specimens/${d.blue["id"]}/measurements`);
    expect(before.body["measurements"]).toEqual([]);
    const adopt = await call(web(subD), "POST", `/ai/drafts/${m.body["draft"]["id"]}/adopt`, {});
    expect(adopt.status).toBe(200);
    const after = await call(web(subD), "GET", `/specimens/${d.blue["id"]}/measurements`);
    expect(after.body["measurements"].map((x: Json) => x["value"])).toEqual([9]);
  });

  it("US-KI-14 a watering drafted on a day is logged on that day when the keeper adopts it three days later", async () => {
    // A second collection for subD needs its own name: the species proposal of "dora" already exists.
    const d = await collection(subD, "doris");
    // The AI tool stamps the draft with the keeper's local day when it is sent (the request's own clock, not the app's).
    const w = await tool(
      subD,
      "record_watering",
      { specimens: [d.blue["id"]], timeZone: TZ },
      DRAFT,
    );
    expect(w.body).toMatchObject({ mode: "draft" });
    const sentOn = w.body["draft"]["content"]["date"];
    // US-KI-14 issue 3233: the inbox names the watered plant before the keeper adopts.
    const inbox = await call(web(subD), "GET", "/ai/drafts");
    const row = inbox.body["drafts"].find((x: Json) => x["id"] === w.body["draft"]["id"]);
    expect(row["plantName"]).toBe((await specimen(subD, d.blue["id"]))["name"]);
    // Adopted three days later by an app whose clock has moved on: the day stored in the draft counts, not the adoption day.
    const later = createApp({ ...app.options, clock: () => new Date(Date.now() + 3 * 86_400_000) });
    const res = await later.request(`/ai/drafts/${w.body["draft"]["id"]}/adopt`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${web(subD)}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
      },
      body: "{}",
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Json)["result"]).toMatchObject({ date: sentOn, created: 1 });
  });

  it("FR-KI-23 a connection of A cannot record a measurement or a watering on B's specimen by id or by name (specimen.not_found)", async () => {
    const measured = async () =>
      (await call(web(subB), "GET", `/specimens/${B.blue["id"]}/measurements`)).body[
        "measurements"
      ];
    const before = await measured();
    for (const ref of [B.blue["id"], nameOf("bernd", "blau")]) {
      const m = await tool(subA, "record_measurement", { specimen: ref, timeZone: TZ, value: 3 });
      expect([ref, m.body["error"]["code"]]).toEqual([ref, "specimen.not_found"]);
      const w = await tool(subA, "record_watering", { specimens: [ref], timeZone: TZ });
      expect([ref, w.body["error"]["code"]]).toEqual([ref, "specimen.not_found"]);
    }
    expect(await measured()).toEqual(before);
  });

  it("US-KI-07 with 'read' only the measurement and the watering are refused: 403 with the scope to request (KI-R8)", async () => {
    const read = ai(subA, "pflanzen:read");
    const measure = await call(read, "POST", `/mcp/specimens/${A.blue["id"]}/measurements`, {
      timeZone: TZ,
      value: 3,
    });
    const water = await call(read, "POST", "/mcp/watering", {
      specimens: [A.blue["id"]],
      timeZone: TZ,
    });
    expect([measure.status, water.status]).toEqual([403, 403]);
  });
});

describe("US-KI-14 KI-R3 a measurement whose quality the AI judged (issue 3399)", () => {
  let plant: Json;
  const judged = (extra: Json = {}) => ({
    specimen: plant["id"],
    timeZone: TZ,
    date: "2026-11-02",
    value: 21,
    quality: "conspicuous",
    note: "braune Spitzen",
    qualityJudgedByAi: true,
    ...extra,
  });
  const measured = async () =>
    (await call(web(subA), "GET", `/specimens/${plant["id"]}/measurements`)).body[
      "measurements"
    ] as Json[];
  const drafts = async (sub: string) =>
    (await call(web(sub), "GET", "/ai/drafts")).body["drafts"] as Json[];
  const decide = (sub: string, id: string, what: "adopt" | "discard") =>
    call(web(sub), "POST", `/ai/drafts/${id}/${what}`, {});

  beforeAll(async () => {
    plant = (
      await call(web(subA), "POST", "/specimens", {
        speciesId: A.species["id"],
        locationId: A.shelf["id"],
        marker: "beurteilt",
        timeZone: TZ,
      })
    ).body;
  });

  it.each([
    ["write", WRITE],
    ["create drafts", DRAFT],
  ])(
    "US-KI-14 US-KI-04 with '%s' it waits as a draft; adopting stores 'AI suggestion accepted'",
    async (_, scope) => {
      const before = await measured();
      const value = scope === WRITE ? 21 : 22;
      const r = await tool(subA, "record_measurement", judged({ value }), scope);
      expect(r.error).toBe(false);
      expect(r.body).toMatchObject({ mode: "draft", created: true, waitsFor: "keeper" });
      expect(r.body).not.toHaveProperty("stepUp");
      expect(await measured()).toEqual(before);
      const { id } = r.body["draft"];
      const row = (await drafts(subA)).find((d) => d["id"] === id);
      expect(row?.["content"]).toEqual({
        specimenId: plant["id"],
        timeZone: TZ,
        date: "2026-11-02",
        value,
        quality: "conspicuous",
        note: "braune Spitzen",
        qualityJudgedByAi: true,
      });
      expect((await decide(subA, id, "adopt")).status).toBe(200);
      const stored = (await measured()).filter((m) => m["value"] === value);
      expect(stored).toMatchObject([
        { quality: "conspicuous", note: "braune Spitzen", ratedBy: "ai_adopted" },
      ]);
    },
  );

  it("US-KI-14 discarding the draft writes nothing, the value included", async () => {
    const before = await measured();
    const r = await tool(subA, "record_measurement", judged({ value: 23 }));
    expect((await decide(subA, r.body["draft"]["id"], "discard")).status).toBe(200);
    expect(await measured()).toEqual(before);
  });

  it("US-KI-14 without the declaration 'write' runs at once and a draft stores 'keeper' when it is adopted", async () => {
    const plain = (value: number) => judged({ value, qualityJudgedByAi: false });
    const at = await tool(subA, "record_measurement", plain(24));
    expect(at.body).toMatchObject({ mode: "written", after: { ratedBy: "keeper" } });
    const { qualityJudgedByAi, ...omitted } = plain(25);
    expect(qualityJudgedByAi).toBe(false);
    const d = await tool(subA, "record_measurement", omitted, DRAFT);
    expect(d.body).toMatchObject({ mode: "draft", stepUp: { right: "write" } });
    await decide(subA, d.body["draft"]["id"], "adopt");
    expect((await measured()).find((m) => m["value"] === 25)?.["ratedBy"]).toBe("keeper");
  });

  it("US-KI-14 P-03 what the operation would refuse stores no draft and names the field", async () => {
    const open = (await drafts(subA)).length;
    const refused = async (extra: Json) => {
      const { error } = (await tool(subA, "record_measurement", judged(extra))).body;
      return [error?.["code"], error?.["details"]?.[0]?.["field"]];
    };
    expect(await refused({ quality: null })).toEqual(["input.invalid", "quality"]);
    expect(await refused({ date: "2026-11-03" })).toEqual(["input.invalid", "date"]);
    expect(await refused({ value: 0.3 })).toEqual(["input.invalid", "value"]);
    expect(await refused({ qualityJudgedByAi: "true" })).toEqual([
      "input.invalid",
      "qualityJudgedByAi",
    ]);
    expect(await drafts(subA)).toHaveLength(open);
  });

  it("FR-KI-23 P-04 A cannot draft it on B's specimen by id or by name, and B neither sees nor adopts A's draft", async () => {
    const before = [(await drafts(subA)).length, (await drafts(subB)).length];
    for (const ref of [B.blue["id"], nameOf("bernd", "blau")]) {
      const r = await tool(subA, "record_measurement", judged({ specimen: ref }));
      expect([ref, r.body["error"]["code"]]).toEqual([ref, "specimen.not_found"]);
    }
    expect([(await drafts(subA)).length, (await drafts(subB)).length]).toEqual(before);
    const own = await tool(subA, "record_measurement", judged({ value: 26 }));
    const { id } = own.body["draft"];
    expect((await drafts(subB)).map((d) => d["id"])).not.toContain(id);
    expect((await decide(subB, id, "adopt")).body["error"]["code"]).toBe("ai.draft_not_found");
    expect((await measured()).map((m) => m["value"])).not.toContain(26);
  });
});

describe("FR-KI-23 tenant isolation of every write tool", () => {
  const specimenArgs: Record<string, Json> = {
    set_specimen_marker: { marker: "fremd" },
    correct_catch_date: { catchDate: "2026-01-01", timeZone: TZ },
    set_specimen_location: { location: "Regal anna" },
    set_specimen_light_zone: { lightZone: null },
    repot_specimen: { timeZone: TZ },
    restore_specimen: {},
    record_measurement: { timeZone: TZ, value: 3 },
  };

  it("FR-KI-23 a connection of A cannot write on B's specimen by id or by name (specimen.not_found)", async () => {
    const before = await specimen(subB, B.blue["id"]);
    for (const [name, args] of Object.entries(specimenArgs))
      for (const ref of [B.blue["id"], nameOf("bernd", "blau")]) {
        const r = await tool(subA, name, { specimen: ref, ...args });
        expect([name, r.body["error"]["code"]]).toEqual([name, "specimen.not_found"]);
      }
    expect(await specimen(subB, B.blue["id"])).toEqual(before);
    // Every tool is covered here or in its own case: create_specimen takes no specimen, record_watering takes a list
    // of specimens (see the case of the watering below).
    expect(Object.keys(specimenArgs).length + 2).toBe(SPECIMEN_WRITES.length);
  });

  it("FR-KI-23 A cannot use B's species, location or light zone by id or by name (not_found, never access.denied)", async () => {
    const n = await count(subB);
    const refs: [string, Json, string][] = [
      ["create_specimen", { species: B.species["id"], timeZone: TZ }, "species.not_found"],
      ["create_specimen", { species: speciesName("bernd"), timeZone: TZ }, "species.not_found"],
      [
        "create_specimen",
        { species: A.species["id"], location: B.shelf["id"], timeZone: TZ, marker: "x1" },
        "location.not_found",
      ],
      [
        "create_specimen",
        { species: A.species["id"], lightZone: "Hell bernd", timeZone: TZ, marker: "x2" },
        "light_zone.not_found",
      ],
      [
        "set_specimen_location",
        { specimen: A.blue["id"], location: "Regal bernd" },
        "location.not_found",
      ],
      [
        "set_specimen_location",
        { specimen: A.blue["id"], location: B.sill["id"] },
        "location.not_found",
      ],
      [
        "set_specimen_light_zone",
        { specimen: A.blue["id"], lightZone: B.bright["id"] },
        "light_zone.not_found",
      ],
    ];
    for (const [name, args, code] of refs) {
      const r = await tool(subA, name, args);
      expect([name, r.body["error"]["code"]]).toEqual([name, code]);
    }
    expect(await count(subB)).toBe(n);
  });

  it("US-KI-14 issue 3233 P-04 the inbox never names another account's private species of a stored draft", async () => {
    // No tool and no route stores such a draft, so two rows of B are seeded.
    const [mine] = (await admin.query("select id from account where subject = $1", [subB])).rows;
    const [connection] = (await call(web(subB), "GET", "/ai/connections")).body["connections"];
    const drafts = new DraftsPostgres(pool);
    const seeded = async (speciesId: string) => {
      const stored = await drafts.create(
        mine.id,
        {
          connectionId: connection.id,
          type: "create_specimen",
          reference: null,
          content: { speciesId },
          contentKey: speciesId,
          source: "write",
        },
        NOW,
      );
      return stored.draft.id;
    };
    const own = await seeded(B.species["id"]);
    const foreign = await seeded(A.species["id"]);
    const inbox = (await call(web(subB), "GET", "/ai/drafts")).body["drafts"] as Json[];
    const named = (id: string) => inbox.find((d) => d["id"] === id)?.["speciesName"];
    expect(named(own)).toBe(`Schreibprobe ${tag} bernd`);
    expect(named(foreign)).toBeNull();
  });
});

describe("FR-KI-23 ids the tools pass on unresolved stay within the account", () => {
  it("FR-KI-23 a pot of B named in repot_specimen is refused and B's pot keeps its plant list", async () => {
    const pot = await call(web(subB), "POST", "/equipment", { type: "Pot", name: `Topf ${tag}` });
    const potId = pot.body["equipment"].id as string;
    const before = await specimen(subA, A.blue["id"]);
    const r = await tool(subA, "repot_specimen", { specimen: A.blue["id"], timeZone: TZ, potId });
    expect(r.error).toBe(true);
    expect(r.body["error"]["code"]).toMatch(/not_found$/);
    expect((await specimen(subA, A.blue["id"]))["repottedAt"]).toBe(before["repottedAt"]);
  });

  it("FR-KI-23 a marker answer for B's specimen in create_specimen never changes B's specimen", async () => {
    const before = await specimen(subB, B.blue["id"]);
    await tool(subA, "create_specimen", {
      species: A.species["id"],
      marker: `m${tag}`.slice(0, 20),
      timeZone: TZ,
      markers: [{ specimenId: B.blue["id"], marker: "fremd" }],
    });
    expect(await specimen(subB, B.blue["id"])).toEqual(before);
  });
});

describe("US-KI-09 KI-R3 the inbox names what a drafted write sets (issue 3407)", () => {
  it("US-KI-09 a repot carries the name of its pot; a pot of another account stays unnamed (P-04)", async () => {
    const g = await collection(subD, "gerda");
    const potOf = async (sub: string, name: string) =>
      (await call(web(sub), "POST", "/equipment", { type: "Pot", name })).body["equipment"].id;
    const own = await potOf(subD, `Tontopf ${tag}`);
    const foreign = await potOf(subB, `Fremdtopf ${tag}`);
    const drafted = async (potId: string) => {
      const args = { specimen: g.blue["id"], timeZone: TZ, potId };
      const r = await tool(subD, "repot_specimen", args, DRAFT);
      const inbox = (await call(web(subD), "GET", "/ai/drafts")).body["drafts"] as Json[];
      return inbox.find((d) => d["id"] === r.body["draft"]["id"])?.["potName"];
    };
    expect(await drafted(own)).toBe(`Tontopf ${tag}`);
    expect(await drafted(foreign)).toBeNull();
  });
});

describe("US-KI-09 KI-R3 the inbox names what adopting adds (issue 3410)", () => {
  const inboxRow = async (id: string) => {
    const inbox = (await call(web(subD), "GET", "/ai/drafts")).body["drafts"] as Json[];
    return inbox.find((d) => d["id"] === id) ?? {};
  };

  it("US-BES-02 a new plant without a location carries the one it stands at after adopting", async () => {
    const h = await collection(subD, "hanna");
    const drafted = async (marker: string) => {
      const args = { species: speciesName("hanna"), marker, timeZone: TZ };
      return (await tool(subD, "create_specimen", args, DRAFT)).body["draft"]["id"] as string;
    };
    expect((await inboxRow(await drafted("grün")))["addedLocationName"]).toBeNull();
    const profile = await call(web(subD), "PUT", `/care-profiles/${h.species["id"]}`, {
      growthLocationId: h.sill["id"],
    });
    expect(profile.status).toBeLessThan(300);
    const id = await drafted("lila");
    expect((await inboxRow(id))["addedLocationName"]).toBe("Fenster hanna");
    const adopted = await call(web(subD), "POST", `/ai/drafts/${id}/adopt`, {});
    expect(adopted.body["result"]["locationId"]).toBe(h.sill["id"]);
    expect(await inboxRow(id)).not.toHaveProperty("addedLocationName");
  });

  it("US-KI-04 a photo assessment names the plant and the measurement it judges", async () => {
    const i = await collection(subD, "ida");
    const plant = i.blue["id"] as string;
    const m = await call(web(subD), "POST", `/specimens/${plant}/measurements`, {
      value: 12.5,
      date: "2026-11-01",
      timeZone: TZ,
      quality: "healthy",
    });
    const id = (m.body["measurement"] ?? m.body)["id"];
    const r = await tool(
      subD,
      "propose_draft",
      {
        type: "photo_assessment",
        content: { measurementId: id, quality: "etiolated" },
        source: "Foto",
      },
      DRAFT,
    );
    const { body } = await call(web(subD), "GET", "/ai/drafts");
    const row = (body["drafts"] as Json[]).find((d) => d["type"] === "photo_assessment");
    expect(r.error).toBe(false);
    expect(row).toMatchObject({
      plantName: (await specimen(subD, plant))["name"],
      measurement: { date: "2026-11-01", value: 12.5 },
    });
  });
});

describe("US-BES-03 removing a marker through the AI client (issue 2844)", () => {
  it("US-BES-03 with 'write' marker null renames to the species name, shown before and after", async () => {
    const e = await collection(subB, "emil");
    const removed = await tool(subB, "set_specimen_marker", {
      specimen: e.blue["id"],
      marker: null,
    });
    expect(removed.error).toBe(false);
    expect(removed.body).toMatchObject({
      before: { marker: "blau" },
      after: { marker: null, name: `Schreibprobe ${tag} emil` },
    });
  });

  it("US-BES-03 with 'create drafts' an empty marker stays a draft, adopting it removes the marker", async () => {
    const f = await collection(subD, "fritz");
    const draft = await tool(
      subD,
      "set_specimen_marker",
      { specimen: f.blue["id"], marker: "" },
      DRAFT,
    );
    expect(draft.body["mode"]).toBe("draft");
    expect((await specimen(subD, f.blue["id"]))["marker"]).toBe("blau");
    // US-KI-09 issue 3208: the inbox names the plant the draft is about.
    const inbox = await call(web(subD), "GET", "/ai/drafts");
    expect(inbox.body["drafts"][0]["plantName"]).toBe((await specimen(subD, f.blue["id"]))["name"]);
    const path = `/ai/drafts/${draft.body["draft"]["id"]}/adopt`;
    expect((await call(web(subD), "POST", path, {})).status).toBe(200);
    expect((await specimen(subD, f.blue["id"]))["marker"]).toBeNull();
  });
});
