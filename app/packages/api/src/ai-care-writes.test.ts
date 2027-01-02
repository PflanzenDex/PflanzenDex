import { randomUUID } from "node:crypto";
import {
  CARE_PHASE_DORMANCY,
  CARE_WRITES,
  InMemoryObjectStore,
  MAX_SWITCH,
  MEDIA_LIMITS,
  thumbnailName,
  TREATMENT_LIMITS,
} from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { measurementPurgeHandlers } from "./care";
import { createSharpProcessor } from "./media";
import {
  ai,
  clientApp,
  DRAFT,
  NOW,
  web,
  type ClientApp,
  type Json,
} from "./ai/drafts/client-writes-test-helpers";
import { PHOTO_MESSAGE_MAX } from "./ai/guard/message-size";

// US-KI-14: the care through the MCP write tools: treatments, care phase moves and the photo of a measurement (real
// PostgreSQL, real image processing, in-memory object store).
let pool: Pool;
let admin: Pool;
let app: ClientApp;
const store = new InMemoryObjectStore();
const tag = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `ki14c-${randomUUID()}`;
const subB = `ki14c-${randomUUID()}`;
const subD = `ki14c-${randomUUID()}`;
/** Sends the one large photo of the file: one large request per account is held or cooling down (NFR-12). */
const subL = `ki14c-${randomUUID()}`;
const SUBS = [subA, subB, subD, subL];
const TZ = "Europe/Berlin";
const TODAY = "2026-11-02";
const call: ClientApp["call"] = (...args) => app.call(...args);
const tool: ClientApp["tool"] = (...args) => app.tool(...args);
const targets = new Map<string, string>();
/** The app and its AI interface three days later: the drafts of `NOW` are still open. */
const LATER = new Date(NOW.getTime() + 3 * 86_400_000);
const adoptLater = async (sub: string, id: string) => {
  const { ai: client, ...rest } = app.options;
  const options = { ...rest, clock: () => LATER, ai: { ...client, clock: () => LATER } };
  const res = await createApp(options as typeof app.options).request(`/ai/drafts/${id}/adopt`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${web(sub)}`,
      "content-type": "application/json",
      "idempotency-key": randomUUID(),
    },
    body: "{}",
  });
  return res.status;
};

async function collection(sub: string, who: string, dormancyFrom = "11-01") {
  const species = await call(web(sub), "POST", "/species", {
    latinName: `Kicare${tag}${who} vera`,
    germanName: `Pflegeprobe ${tag} ${who}`,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
    dormancyFrom,
    dormancyUntil: "03-15",
  });
  const cool = await call(web(sub), "POST", "/locations", { name: `Flur ${who}`, kind: "indoor" });
  const plant = async (marker: string) => {
    const r = await call(web(sub), "POST", "/specimens", {
      speciesId: species.body["id"],
      marker,
      timeZone: TZ,
    });
    return { id: r.body["id"] as string, name: `Pflegeprobe ${tag} ${who} – ${marker}` };
  };
  return { cool: cool.body, blue: await plant("blau"), red: await plant("rot"), plant };
}
type Collection = Awaited<ReturnType<typeof collection>>;
let A: Collection;
let B: Collection;
let D: Collection;

const accountOf = async (sub: string) =>
  (await admin.query("select id from account where subject = $1", [sub])).rows[0].id as string;
const treatmentsOf = async (sub: string) =>
  (
    await admin.query(
      "select id, reason, done_at::text from treatment where account_id = $1 order by due_at, id",
      [await accountOf(sub)],
    )
  ).rows as Json[];
const inboxRow = async (sub: string, id: string) =>
  ((await call(web(sub), "GET", "/ai/drafts")).body["drafts"] as Json[]).find(
    (d) => d["id"] === id,
  ) as Json;
const adopt = (sub: string, id: string) => call(web(sub), "POST", `/ai/drafts/${id}/adopt`, {});
const lastLog = async (sub: string) =>
  (await call(web(sub), "GET", "/ai/log")).body["log"][0] as Json;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = clientApp(pool, {
    aiClock: () => NOW,
    media: { store, processor: createSharpProcessor() },
    // A place of its own per phase, so a move on a day of the growth phase has another target.
    phaseLocation: {
      phaseLocation: async (userId, _species, phase) =>
        targets.get(phase === CARE_PHASE_DORMANCY ? userId : `${userId} growth`) ?? null,
    },
  });
  for (const sub of SUBS) await call(web(sub), "GET", "/account");
  A = await collection(subA, "anna");
  B = await collection(subB, "bernd");
  D = await collection(subD, "dina");
  for (const [sub, c] of [
    [subA, A],
    [subB, B],
    [subD, D],
  ] as const)
    targets.set(await accountOf(sub), c.cool["id"]);
  await app.allow(subA, "write");
  await app.allow(subB, "write");
  await app.allow(subD, "drafts");
});
afterAll(async () => {
  const mine = "(select id from account where subject = any($1))";
  await admin.query(`delete from specimen where account_id in ${mine}`, [SUBS]);
  await admin.query(
    `delete from species where id in (select object_id from review_case where account_id in ${mine})`,
    [SUBS],
  );
  await admin.query(
    `delete from job where payload->>'accountId' in
       (select id::text from account where subject = any($1))`,
    [SUBS],
  );
  await admin.query("delete from account where subject = any($1)", [SUBS]);
  await pool.end();
  await admin.end();
});

const plan = (specimens: string[], reason: string, more: Json = {}) => ({
  specimens,
  reason,
  date: "2026-11-05",
  ...more,
});

describe("US-KI-14 US-BEH-01 US-BEH-03 treatments through the AI client", () => {
  it("US-KI-14 plan_treatment plans a course for several plants by name, complete_treatment ticks one off by name", async () => {
    const r = await tool(
      subA,
      "plan_treatment",
      plan([A.blue.name, A.red.id], "Wollläuse", { agent: "Neemöl", count: 2, intervalDays: 5 }),
    );
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({ mode: "written", operation: "treatment.plan", before: null });
    const rows = (await treatmentsOf(subA)).filter((t) => t["reason"] === "Wollläuse");
    expect(rows).toHaveLength(4);
    // P-10: the log names the write, not the words of the client.
    expect(JSON.stringify(await lastLog(subA))).not.toContain("Wollläuse");
    const name = `${A.blue.name}: Wollläuse, 2026-11-10`;
    const done = await tool(subA, "complete_treatment", { treatment: name, timeZone: TZ });
    expect(done.body).toMatchObject({
      mode: "written",
      operation: "treatment.complete",
      before: { doneAt: null },
      after: { doneAt: TODAY, dueAt: "2026-11-10" },
      result: { changed: true },
    });
    const again = await tool(subA, "complete_treatment", { treatment: name, timeZone: TZ });
    expect(again.body["result"]["changed"]).toBe(false);
  });

  it("FR-KI-14 the key of the app's plan and tick-off repeats them through the tools", async () => {
    const [planKey, doneKey] = [randomUUID(), randomUUID()];
    const { specimens, ...form } = plan([A.blue.id], "Schildläuse");
    const appPlan = await call(
      web(subA),
      "POST",
      "/treatments",
      { ...form, specimenIds: specimens },
      planKey,
    );
    expect(appPlan.status).toBe(201);
    const repeated = await tool(subA, "plan_treatment", {
      specimens,
      ...form,
      idempotencyKey: planKey,
    });
    expect(repeated.body["result"]).toEqual(appPlan.body);
    const id = (await treatmentsOf(subA)).find((t) => t["reason"] === "Schildläuse")?.["id"];
    const path = `/treatments/${id}/complete`;
    const appDone = await call(web(subA), "POST", path, { timeZone: TZ }, doneKey);
    expect(appDone.status).toBe(200);
    const tick = { treatment: id, timeZone: TZ, idempotencyKey: doneKey };
    const done = await tool(subA, "complete_treatment", tick);
    expect(done.body["result"]).toEqual(appDone.body);
  });

  it("FR-KI-23 A can neither plan on B's plants nor tick off B's treatment, by id or by name", async () => {
    await tool(subB, "plan_treatment", plan([B.blue.id], "Trauermücken"));
    const before = await treatmentsOf(subB);
    const mine = (await treatmentsOf(subA)).length;
    for (const ref of [B.blue.id, B.blue.name]) {
      const r = await tool(subA, "plan_treatment", plan([A.blue.id, ref], "fremd"));
      expect([ref, r.body["error"]["code"]]).toEqual([ref, "specimen.not_found"]);
    }
    for (const ref of [before[0]?.["id"], `${B.blue.name}: Trauermücken, 2026-11-05`]) {
      const r = await tool(subA, "complete_treatment", { treatment: ref, timeZone: TZ });
      expect([ref, r.body["error"]["code"]]).toEqual([ref, "treatment.not_found"]);
    }
    expect(await treatmentsOf(subB)).toEqual(before);
    expect(await treatmentsOf(subA)).toHaveLength(mine);
  });

  it("US-KI-14 with 'create drafts' plan and tick-off wait for the keeper, the inbox names what they change", async () => {
    const p = await tool(subD, "plan_treatment", plan([D.blue.id, D.red.id], "Thripse"), DRAFT);
    expect(p.body).toMatchObject({ mode: "draft", stepUp: { right: "write" } });
    expect(await treatmentsOf(subD)).toEqual([]);
    const planId = p.body["draft"]["id"];
    expect((await inboxRow(subD, planId))["plantNames"]).toEqual([D.blue.name, D.red.name]);
    expect((await adopt(subD, planId)).status).toBe(200);
    const [first] = await treatmentsOf(subD);
    const tick = { treatment: first?.["id"], timeZone: TZ };
    const c = await tool(subD, "complete_treatment", tick, DRAFT);
    const doneId = c.body["draft"]["id"];
    expect(c.body["draft"]["content"]["date"]).toBe(TODAY);
    expect(await inboxRow(subD, doneId)).toMatchObject({
      treatment: { reason: "Thripse", agent: null, dueAt: "2026-11-05" },
    });
    expect((await adopt(subD, doneId)).status).toBe(200);
    expect((await treatmentsOf(subD)).map((t) => t["done_at"])).toContain(TODAY);
  });
});

describe("US-KI-14 NFR-08 a draft counts for the day the client sent it", () => {
  it("US-KI-14 NFR-08 a tick-off adopted three days later is done on the day it was sent", async () => {
    await call(web(subD), "POST", "/treatments", {
      specimenIds: [D.red.id],
      reason: "Rost",
      date: "2026-11-01",
    });
    const treatment = `${D.red.name}: Rost, 2026-11-01`;
    const r = await tool(subD, "complete_treatment", { treatment, timeZone: TZ }, DRAFT);
    expect(await adoptLater(subD, r.body["draft"]["id"])).toBe(200);
    const row = (await treatmentsOf(subD)).find((t) => t["reason"] === "Rost");
    expect(row?.["done_at"]).toBe(TODAY);
  });

  it("US-KI-14 KI-R3 a move adopted after the phase changed goes to the target the inbox showed", async () => {
    // Growth on 2 November, dormancy from 4 November on: another target on the day of the adoption.
    const late = await collection(subD, "doris", "11-04");
    const account = await accountOf(subD);
    targets.set(`${account} growth`, late.cool["id"]);
    const input = { specimens: [late.blue.id], timeZone: TZ };
    const r = await tool(subD, "confirm_care_phase_move", input, DRAFT);
    const id = r.body["draft"]["id"];
    expect((await inboxRow(subD, id))["targetNames"]).toEqual(["Flur doris"]);
    expect(await adoptLater(subD, id)).toBe(200);
    const moved = (await call(web(subD), "GET", `/specimens/${late.blue.id}`)).body;
    expect(moved["locationId"]).toBe(late.cool["id"]);
    expect(late.cool["id"]).not.toBe(targets.get(account));
  });
});

describe("US-KI-14 US-PHA-03 care phase moves through the AI client", () => {
  const place = async (sub: string, id: string) =>
    (await call(web(sub), "GET", `/specimens/${id}`)).body["locationId"] ?? null;

  it("US-KI-14 FR-KI-14 confirm_care_phase_move moves to the target and repeats the app's key", async () => {
    const r = await tool(subA, "confirm_care_phase_move", {
      specimens: [A.blue.name],
      timeZone: TZ,
    });
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({ mode: "written", before: [{ location: null }] });
    expect(r.body["after"][0]["location"]["id"]).toBe(A.cool["id"]);
    expect(await place(subA, A.blue.id)).toBe(A.cool["id"]);
    const key = randomUUID();
    const form = { specimenIds: [A.red.id], timeZone: TZ };
    const appCall = await call(web(subA), "POST", "/care-phases/confirm", form, key);
    expect(appCall.status).toBe(200);
    const again = await tool(subA, "confirm_care_phase_move", {
      specimens: [A.red.id],
      timeZone: TZ,
      idempotencyKey: key,
    });
    expect(again.body["result"]).toEqual(appCall.body);
  });

  it("FR-KI-23 one plant of B refuses the whole move of A; nothing moves", async () => {
    const extra = await A.plant("gelb");
    for (const ref of [B.blue.id, B.blue.name]) {
      const input = { specimens: [extra.id, ref], timeZone: TZ };
      const r = await tool(subA, "confirm_care_phase_move", input);
      expect([ref, r.body["error"]["code"]]).toEqual([ref, "specimen.not_found"]);
    }
    expect([await place(subA, extra.id), await place(subB, B.blue.id)]).toEqual([null, null]);
  });

  it("US-KI-14 KI-R3 a drafted move shows the target per plant before the keeper adopts it", async () => {
    const input = { specimens: [D.blue.id], timeZone: TZ };
    const r = await tool(subD, "confirm_care_phase_move", input, DRAFT);
    const id = r.body["draft"]["id"];
    expect(await inboxRow(subD, id)).toMatchObject({
      plantNames: [D.blue.name],
      targetNames: ["Flur dina"],
    });
    expect(await place(subD, D.blue.id)).toBeNull();
    expect((await adopt(subD, id)).status).toBe(200);
    expect(await place(subD, D.blue.id)).toBe(D.cool["id"]);
  });
});

const plain = () =>
  sharp({ create: { width: 400, height: 300, channels: 3, background: "#2a7a3a" } });
/** Noise does not compress, so the file is larger than any other message may be. */
const noisy = (width: number, height: number) =>
  sharp(Buffer.from(Array.from({ length: width * height * 3 }, (_, i) => (i * i * 31) % 251)), {
    raw: { width, height, channels: 3 },
  });
const gpsPhoto = (source = plain()) =>
  source
    .jpeg({ quality: 100 })
    .withExif({
      IFD0: { Make: "TestCam" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1" },
    })
    .toBuffer();
const image = (bytes: Uint8Array) => ({
  mimeType: "image/jpeg",
  data: Buffer.from(bytes).toString("base64"),
});
/** A fresh plant with a measurement of today. */
const measured = async (sub: string, c: Collection, marker: string) => {
  const plant = await c.plant(marker);
  const m = await call(web(sub), "POST", `/specimens/${plant.id}/measurements`, {
    timeZone: TZ,
    value: 9,
  });
  expect(m.status).toBe(201);
  return plant;
};
const photoOf = async (sub: string, id: string) =>
  (await call(web(sub), "GET", `/specimens/${id}/measurements`)).body["last"]["photo"] as
    string | null;
/** The stored image is a small WebP without any metadata of the camera (QG-D3). */
const expectClean = async (account: string, name: string) => {
  for (const object of [name, thumbnailName(name)]) {
    const stored = await store.get(account, object);
    if (!stored.ok) throw new Error(`not stored: ${object}`);
    const meta = await sharp(stored.value.bytes).metadata();
    expect([meta.format, meta.exif]).toEqual(["webp", undefined]);
    expect(Buffer.from(stored.value.bytes).includes(Buffer.from("TestCam"))).toBe(false);
  }
};
const attach = (
  sub: string,
  specimen: string,
  bytes: Uint8Array,
  more: Json = {},
  scope?: string,
) =>
  tool(
    sub,
    "attach_measurement_photo",
    { specimen, timeZone: TZ, ...image(bytes), ...more },
    ...(scope ? [scope] : []),
  );

describe("US-KI-14 US-WAC-06 the photo of a measurement through the AI client", () => {
  it("QG-D3 US-KI-14 an image over 1 MiB arrives through /mcp and is stored without EXIF and GPS", async () => {
    const plant = await measured(subA, A, "foto");
    const bytes = await gpsPhoto(noisy(1400, 1100));
    expect(bytes.length).toBeGreaterThan(1024 * 1024);
    const r = await attach(subA, plant.name, bytes);
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({ mode: "written", operation: "measurement.photo" });
    const name = await photoOf(subA, plant.id);
    expect(name).toBe(r.body["result"]["photo"]);
    await expectClean(await accountOf(subA), name ?? "");
    // Only the keeper replaces a photo: the old one would be gone for good (FR-KI-12).
    const codes = [];
    for (const more of [{}, { replace: true }])
      codes.push((await attach(subA, plant.id, await gpsPhoto(), more)).body["error"]["code"]);
    expect(codes).toEqual(["measurement.photo_exists", "input.invalid"]);
    expect(await photoOf(subA, plant.id)).toBe(name);
  });

  it("FR-KI-14 the key of the app's upload repeats it; no second image is stored", async () => {
    const plant = await measured(subA, A, "schluessel");
    const bytes = await gpsPhoto();
    const key = randomUUID();
    const path = `/specimens/${plant.id}/measurements/photo?timeZone=${TZ}`;
    const res = await createApp(app.options).request(path, {
      method: "POST",
      headers: {
        authorization: `Bearer ${web(subA)}`,
        "content-type": "image/jpeg",
        "idempotency-key": key,
        "content-length": String(bytes.length),
      },
      body: new Uint8Array(bytes),
    });
    expect(res.status).toBe(201);
    const objects = store.objectCount();
    const r = await attach(subA, plant.id, bytes, { idempotencyKey: key });
    expect(r.body["result"]).toEqual(await res.json());
    expect(store.objectCount()).toBe(objects);
  });

  it("FR-KI-23 A cannot attach a photo to B's measurement by id or by name, directly or as a draft", async () => {
    const plant = await measured(subB, B, "foto");
    const objects = store.objectCount();
    const bytes = await gpsPhoto();
    for (const ref of [plant.id, plant.name])
      for (const [sub, scope] of [
        [subA, undefined],
        [subD, DRAFT],
      ] as const) {
        const r = await attach(sub, ref, bytes, {}, scope);
        expect([ref, r.body["error"]["code"]]).toEqual([ref, "specimen.not_found"]);
      }
    expect(await photoOf(subB, plant.id)).toBeNull();
    expect(store.objectCount()).toBe(objects);
  });

  it.each([
    ["text that is no base64", { data: "no base64!" }, "input.invalid"],
    ["a type the upload refuses", { mimeType: "image/gif" }, "input.invalid"],
    ["base64 that is no image", { data: "AAAA" }, "media.not_an_image"],
    ["a day without a measurement", { date: "2026-10-01" }, "measurement.not_found"],
    ["a day in the future", { date: "2026-11-09" }, "input.invalid"],
  ])("P-03 US-KI-14 refuses %s and stores nothing", async (what, more, code) => {
    const plant = await measured(subA, A, `nein ${what.length}`);
    const objects = store.objectCount();
    const r = await attach(subA, plant.id, await gpsPhoto(), more);
    expect(r.body["error"]["code"]).toBe(code);
    expect(store.objectCount()).toBe(objects);
  });

  it("US-KI-14 issue 3399 a measurement the AI judged takes a photo only after the keeper adopted its draft", async () => {
    const plant = await A.plant("wartet");
    const m = await tool(subA, "record_measurement", {
      specimen: plant.id,
      timeZone: TZ,
      date: TODAY,
      value: 8,
      quality: "healthy",
      qualityJudgedByAi: true,
    });
    expect(m.body["mode"]).toBe("draft");
    const early = await attach(subA, plant.id, await gpsPhoto(), { date: TODAY });
    expect(early.body["error"]["code"]).toBe("measurement.not_found");
    expect((await adopt(subA, m.body["draft"]["id"])).status).toBe(200);
    const late = await attach(subA, plant.id, await gpsPhoto(), { date: TODAY });
    expect(late.body["mode"]).toBe("written");
  });

  it("US-KI-14 an image over the upload limit is media.too_large on the route", async () => {
    const big = await collection(subL, "gross");
    const data = "A".repeat(Math.ceil(MEDIA_LIMITS.uploadMaxBytes / 3) * 4 + 4);
    const r = await call(ai(subL), "POST", `/mcp/specimens/${big.blue.id}/measurements/photo`, {
      timeZone: TZ,
      mimeType: "image/jpeg",
      data,
    });
    expect([r.status, r.body["error"]["code"]]).toEqual([413, "media.too_large"]);
  });

  it("US-KI-14 the routes behind the tools refuse a large message before they parse it", async () => {
    const parse = vi.spyOn(JSON, "parse");
    const send = async (path: string, body: string) => {
      parse.mockClear();
      const res = await createApp(app.options).request(path, {
        method: "POST",
        headers: {
          authorization: `Bearer ${ai(subD, DRAFT)}`,
          "content-type": "application/json",
          "idempotency-key": randomUUID(),
          "content-length": String(Buffer.byteLength(body)),
        },
        body,
      });
      const large = parse.mock.calls.some(([text]) => String(text).length > 1024 * 1024);
      return [path, res.status, large];
    };
    const photo = `/mcp/specimens/${D.blue.id}/measurements/photo`;
    const objects = `"a":[${"{},".repeat(500_000)}{}]`;
    const image = `"data":"${"A".repeat(2 * 1024 * 1024)}"`;
    try {
      for (const body of [`{${objects}}`, `{"data":"AAAA",${objects}}`])
        expect(await send(photo, body)).toEqual([photo, 413, false]);
      // An image may be large; this one is refused by its content.
      const read = await send(photo, `{"timeZone":"${TZ}","mimeType":"image/jpeg",${image}}`);
      expect([read[1] === 413, read[2]]).toEqual([false, true]);
      for (const path of ["/mcp/treatments", "/mcp/drafts", "/mcp/discover/decisions"])
        for (const body of [`{${objects}}`, `{${image}}`])
          expect(await send(path, body)).toEqual([path, 413, false]);
    } finally {
      parse.mockRestore();
    }
  });

  it("US-KI-14 NFR-12 every write route under /mcp answers 413 above its limit; the routes come from the app, so a new one is covered", async () => {
    const live = createApp(app.options);
    // `/mcp` itself answers PUT, PATCH and DELETE with 405 before it reads a body (mcp-routes.ts): they are no write.
    const writes = live.routes.filter(
      (r) =>
        ["POST", "PUT", "PATCH", "DELETE"].includes(r.method) &&
        /^\/mcp(\/|$)/.test(r.path) &&
        !(r.path === "/mcp" && r.method !== "POST"),
    );
    const names = writes.map((r) => `${r.method} ${r.path}`);
    // The task routes are among them, and the JSON-RPC envelope: the list is not empty by accident.
    expect(names).toEqual(
      expect.arrayContaining(["POST /mcp", "POST /mcp/tasks/:id/claim", "POST /mcp/drafts"]),
    );
    // Above PHOTO_MESSAGE_MAX every route's own limit is exceeded, so each must answer 413 before it reads the body.
    const big = `{"a":"${"A".repeat(PHOTO_MESSAGE_MAX)}"}`;
    const answers: string[] = [];
    for (const r of writes) {
      const path = r.path.replace(/:[^/]+/g, "00000000-0000-4000-8000-000000000000");
      const res = await live.request(path, {
        method: r.method,
        headers: {
          authorization: `Bearer ${ai(subD, DRAFT)}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "idempotency-key": randomUUID(),
          "content-length": String(Buffer.byteLength(big)),
        },
        body: big,
      });
      if (res.status !== 413) answers.push(`${r.method} ${r.path} ${res.status}`);
    }
    expect(answers).toEqual([]);
  });

  it("US-KI-14 without a photo store the tool says so, as the upload does", async () => {
    const plant = await measured(subA, A, "ohne");
    const { ai: client, reviewer, clock } = app.options;
    const without = { pool, ai: client, reviewer, clock } as typeof app.options;
    const text = JSON.stringify({ timeZone: TZ, ...image(await gpsPhoto()) });
    const res = await createApp(without).request(`/mcp/specimens/${plant.id}/measurements/photo`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${ai(subA)}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
        "content-length": String(Buffer.byteLength(text)),
      },
      body: text,
    });
    expect(((await res.json()) as Json)["error"]["code"]).toBe("media.storage_unavailable");
  });
});

describe("US-KI-14 KI-R3 QG-D3 a photo that waits for the keeper", () => {
  const drafted = async (marker: string) => {
    const plant = await measured(subD, D, marker);
    const r = await attach(subD, plant.id, await gpsPhoto(), {}, DRAFT);
    expect(r.body["mode"]).toBe("draft");
    const { id, content } = r.body["draft"] as Json;
    return { plant, id: id as string, photo: content["photo"] as string, content };
  };
  const picture = (sub: string, id: string) =>
    createApp(app.options).request(`/ai/drafts/${id}/photo?size=thumb`, {
      headers: { authorization: `Bearer ${web(sub)}` },
    });
  const isStored = async (name: string) => (await store.get(await accountOf(subD), name)).ok;

  it("QG-D3 the waiting photo is clean, the draft holds no bytes; adopting attaches a copy and removes the waiting one", async () => {
    const { plant, id, photo, content } = await drafted("entwurf");
    expect(Object.keys(content)).not.toContain("data");
    await expectClean(await accountOf(subD), photo);
    expect(await photoOf(subD, plant.id)).toBeNull();
    const shown = await picture(subD, id);
    expect([shown.status, shown.headers.get("content-type")]).toEqual([200, "image/webp"]);
    expect((await adopt(subD, id)).status).toBe(200);
    const attached = (await photoOf(subD, plant.id)) ?? "";
    expect(attached).not.toBe(photo);
    await expectClean(await accountOf(subD), attached);
    expect([await isStored(photo), await isStored(thumbnailName(photo))]).toEqual([false, false]);
    expect((await picture(subD, id)).status).toBe(404);
  });

  it("P-04 FR-KI-23 the picture of a foreign draft is not found", async () => {
    const { id } = await drafted("fremd");
    const r = await picture(subB, id);
    expect([r.status, ((await r.json()) as Json)["error"]["code"]]).toEqual([
      404,
      "ai.draft_not_found",
    ]);
  });

  it("US-KI-14 the same photo again is the same draft and leaves one waiting copy", async () => {
    const { plant, id } = await drafted("doppelt");
    const objects = store.objectCount();
    const again = await attach(subD, plant.id, await gpsPhoto(), {}, DRAFT);
    expect(again.body["draft"]["id"]).toBe(id);
    expect(store.objectCount()).toBe(objects);
  });

  it("US-KI-14 a measurement that has a photo takes no draft", async () => {
    const { plant, id } = await drafted("voll");
    await adopt(subD, id);
    const objects = store.objectCount();
    const r = await attach(subD, plant.id, await gpsPhoto(noisy(50, 30)), {}, DRAFT);
    expect(r.body["error"]["code"]).toBe("measurement.photo_exists");
    expect(store.objectCount()).toBe(objects);
  });

  it("P-05 discarding removes the waiting photo", async () => {
    const { id, photo } = await drafted("weg");
    expect((await call(web(subD), "POST", `/ai/drafts/${id}/discard`, {})).status).toBe(200);
    expect([await isStored(photo), await isStored(thumbnailName(photo))]).toEqual([false, false]);
  });

  it("P-05 the ordered job removes the photo of an expired draft, after the 14 days", async () => {
    const { photo } = await drafted("abgelaufen");
    const { rows } = await admin.query(
      "select type, payload, run_at from job where payload->>'photo' = $1",
      [photo],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].run_at.toISOString()).toBe("2026-11-17T10:00:00.000Z");
    const handler = Object.entries(measurementPurgeHandlers(pool, store)).find(
      ([type]) => type === rows[0].type,
    )?.[1];
    await handler?.({ payload: rows[0].payload } as never, NOW);
    expect([await isStored(photo), await isStored(thumbnailName(photo))]).toEqual([false, false]);
  });
});

describe("US-KI-14 only the tool creates a draft of a care write", () => {
  it.each(CARE_WRITES)("US-KI-14 propose_draft refuses %s and stores nothing", async (type) => {
    const before = (await call(web(subA), "GET", "/ai/drafts")).body["drafts"];
    const r = await call(ai(subA), "POST", "/mcp/drafts", {
      type,
      content: { photo: `draft-${randomUUID()}.webp` },
      source: "x",
    });
    expect([r.status, r.body["error"]["details"]]).toEqual([
      400,
      [{ field: "type", code: "input.invalid" }],
    ]);
    expect((await call(web(subA), "GET", "/ai/drafts")).body["drafts"]).toEqual(before);
    const types = await call(ai(subA), "GET", "/mcp/draft-types");
    expect(JSON.stringify(types.body)).not.toContain(type);
  });
});

describe("US-KI-07 KI-R8 the care tools need their right", () => {
  it("US-KI-07 with 'read' only every care write is refused with 403", async () => {
    const read = ai(subA, "pflanzen:read");
    const paths = [
      "/mcp/treatments",
      "/mcp/treatments/x/complete",
      "/mcp/care-phases/confirm",
      `/mcp/specimens/${A.blue.id}/measurements/photo`,
      `/mcp/specimens/${A.blue.id}/measurements/${TODAY}/correct`,
    ];
    expect(paths).toHaveLength(CARE_WRITES.length);
    for (const path of paths)
      expect([path, (await call(read, "POST", path, { timeZone: TZ })).status]).toEqual([
        path,
        403,
      ]);
  });

  it("US-KI-14 a large message is parsed only for a photo call with a right above 'read'", async () => {
    const parse = vi.spyOn(JSON, "parse");
    const send = async (scope: string, body: string) => {
      parse.mockClear();
      const res = await createApp(app.options).request("/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${ai(subA, scope)}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "content-length": String(Buffer.byteLength(body)),
        },
        body,
      });
      const large = parse.mock.calls.some(([text]) => String(text).length > 1024 * 1024);
      return [res.status, large];
    };
    const message = (args: string, name = "attach_measurement_photo") =>
      `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"${name}","arguments":{${args}}}}`;
    const data = `"data":"${"A".repeat(2 * 1024 * 1024)}"`;
    const objects = `"a":[${"{},".repeat(500_000)}{}]`;
    const read = "pflanzen:read";
    try {
      expect(await send(read, message(data))).toEqual([413, false]);
      expect(await send(DRAFT, message(objects))).toEqual([413, false]);
      expect(await send(DRAFT, message(`"data":"AAAA",${objects}`))).toEqual([413, false]);
      expect(await send(DRAFT, message(data, "plan_treatment"))).toEqual([413, false]);
      expect(await send(DRAFT, message(data))).toEqual([200, true]);
    } finally {
      parse.mockRestore();
    }
  });

  it("US-KI-14 any other tool keeps the limit of 1 MiB: 413", async () => {
    const post = (token: string, name: string) => {
      const text = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: { reason: "x".repeat(1024 * 1024) } },
      });
      return createApp(app.options).request("/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "content-length": String(Buffer.byteLength(text)),
        },
        body: text,
      });
    };
    expect((await post(ai(subA), "plan_treatment")).status).toBe(413);
    // Without a valid token nothing of the message is read.
    expect((await post("nobody", "attach_measurement_photo")).status).toBe(401);
  });
});

describe("US-KI-14 FR-KI-20 the lists of the care tools take as many plants as the operations", () => {
  it.each([
    ["plan_treatment", TREATMENT_LIMITS.specimens, { reason: "x", date: "2026-11-05" }],
    ["confirm_care_phase_move", MAX_SWITCH, { timeZone: TZ }],
  ])("FR-KI-20 %s takes %i references and refuses one more", async (name, max, rest) => {
    const list = async (length: number) =>
      (await tool(subA, name, { specimens: Array(length).fill(B.blue.id), ...rest })).body["error"][
        "code"
      ];
    // Within the bound the references are resolved (and here not found); above it none is.
    expect([await list(max), await list(max + 1)]).toEqual(["specimen.not_found", "input.invalid"]);
  });
});
