import { randomUUID } from "node:crypto";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clientApp,
  DRAFT,
  NOW,
  web,
  type ClientApp,
  type Json,
} from "./client-writes-test-helpers";

// US-KI-14 (issue 3427): the day of a tick-off and the correction of a saved measurement through the MCP tools, on a real
// PostgreSQL. NOW is 2 November 2026, 11:00 in Berlin.
let pool: Pool;
let admin: Pool;
let app: ClientApp;
const subA = `ki14k-${randomUUID()}`;
const subB = `ki14k-${randomUUID()}`;
const subD = `ki14k-${randomUUID()}`;
const SUBS = [subA, subB, subD];
const TZ = "Europe/Berlin";
const TODAY = "2026-11-02";
const TOMORROW = "2026-11-03";
const FIRST_DAY = "2026-08-04"; // 90 days back
const TOO_OLD = "2026-08-03";
const tag = randomUUID().replace(/[^a-f]/g, "");
const species = new Map<string, string>();
const speciesName = (sub: string) => `Korrekturprobe ${tag} ${SUBS.indexOf(sub)}`;
let counter = 0;

const call: ClientApp["call"] = (...args) => app.call(...args);
const tool: ClientApp["tool"] = (...args) => app.tool(...args);
const codeOf = (r: { body: Json }) => r.body["error"]?.code as string | undefined;
const adopt = (sub: string, id: string) => call(web(sub), "POST", `/ai/drafts/${id}/adopt`, {});
const inbox = async (sub: string) =>
  (await call(web(sub), "GET", "/ai/drafts")).body["drafts"] as Json[];
const inboxRow = async (sub: string, id: string) =>
  (await inbox(sub)).find((d) => d["id"] === id) as Json;

/** A fresh plant of the account with its readable name. */
async function plant(sub: string) {
  const marker = `nr${++counter}`;
  const input = { speciesId: species.get(sub), marker, timeZone: TZ };
  const r = await call(web(sub), "POST", "/specimens", input);
  expect(r.status).toBe(201);
  return { id: r.body["id"] as string, name: `${speciesName(sub)} – ${marker}` };
}
const measure = async (sub: string, specimen: string, date: string, value: number) => {
  const input = { timeZone: TZ, date, value, quality: "conspicuous", note: "Blatt braun" };
  const r = await call(web(sub), "POST", `/specimens/${specimen}/measurements`, input);
  expect(r.status).toBe(201);
  return r.body as Json;
};
const rowsOf = async (sub: string, specimen: string) =>
  (await call(web(sub), "GET", `/specimens/${specimen}/measurements`)).body[
    "measurements"
  ] as Json[];

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = clientApp(pool, { aiClock: () => NOW });
  for (const sub of SUBS) await call(web(sub), "GET", "/account");
  for (const [i, sub] of SUBS.entries()) {
    const r = await call(web(sub), "POST", "/species", {
      latinName: `Kikorr${tag}${"abd"[i]} vera`,
      germanName: speciesName(sub),
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    expect(r.status).toBe(201);
    species.set(sub, r.body["id"]);
  }
  await app.allow(subA, "write");
  await app.allow(subB, "write");
  await app.allow(subD, "drafts");
});
afterAll(async () => {
  await admin.query(
    "delete from specimen where account_id in (select id from account where subject = any($1))",
    [SUBS],
  );
  await admin.query("delete from species where id = any($1)", [[...species.values()]]);
  await admin.query("delete from account where subject = any($1)", [SUBS]);
  await pool.end();
  await admin.end();
});

describe("US-KI-14 US-BEH-03 complete_treatment takes the day it was done", () => {
  const planned = async (sub: string) => {
    const { id } = await plant(sub);
    const form = { specimenIds: [id], reason: "Pilz", date: "2026-08-01" };
    const r = await call(web(sub), "POST", "/treatments", form);
    expect(r.status).toBe(201);
    const row = await admin.query("select id from treatment where specimen_id = $1", [id]);
    return row.rows[0].id as string;
  };
  const doneAt = async (id: string) =>
    (await admin.query("select done_at::text from treatment where id = $1", [id])).rows[0].done_at;
  const tick = (sub: string, treatment: string, date?: string, scope?: string) =>
    tool(
      sub,
      "complete_treatment",
      { treatment, timeZone: TZ, ...(date ? { date } : {}) },
      ...(scope ? [scope] : []),
    );

  it("US-KI-14 a past day is stored, up to 90 days back; without a day it is today", async () => {
    for (const [date, stored] of [
      ["2026-10-12", "2026-10-12"],
      [FIRST_DAY, FIRST_DAY],
      [undefined, TODAY],
    ] as const) {
      const id = await planned(subA);
      const r = await tick(subA, id, date);
      expect(r.body).toMatchObject({ mode: "written", after: { doneAt: stored } });
      expect(await doneAt(id)).toBe(stored);
    }
  });

  it("US-KI-14 P-03 a day after today or more than 90 days back is refused, and it becomes no draft", async () => {
    const [mine, drafted] = [await planned(subA), await planned(subD)];
    const before = (await inbox(subD)).length;
    for (const date of [TOMORROW, TOO_OLD]) {
      expect(codeOf(await tick(subA, mine, date))).toBe("input.invalid");
      expect(codeOf(await tick(subD, drafted, date, DRAFT))).toBe("input.invalid");
    }
    expect([await doneAt(mine), await doneAt(drafted)]).toEqual([null, null]);
    expect(await inbox(subD)).toHaveLength(before);
  });

  it("US-KI-14 US-KI-09 the draft holds the day that adopting writes", async () => {
    const id = await planned(subD);
    const r = await tick(subD, id, "2026-10-12", DRAFT);
    const draft = r.body["draft"]["id"];
    expect((await inboxRow(subD, draft))["content"]["date"]).toBe("2026-10-12");
    expect((await adopt(subD, draft)).status).toBe(200);
    expect(await doneAt(id)).toBe("2026-10-12");
  });

  it("FR-KI-14 FR-KI-23 the app's key repeats the dated tick-off; B's treatment stays open", async () => {
    const [mine, foreign, key] = [await planned(subA), await planned(subB), randomUUID()];
    const input = { timeZone: TZ, date: "2026-10-12" };
    const viaApp = await call(web(subA), "POST", `/treatments/${mine}/complete`, input, key);
    const viaTool = await tool(subA, "complete_treatment", {
      treatment: mine,
      ...input,
      idempotencyKey: key,
    });
    expect(viaTool.body["result"]).toEqual(viaApp.body);
    expect(codeOf(await tick(subA, foreign, "2026-10-12"))).toBe("treatment.not_found");
    expect(await doneAt(foreign)).toBeNull();
  });
});

describe("US-KI-14 US-WAC-08 correct_measurement", () => {
  let mine: { id: string; name: string };
  let saved: Json;
  beforeEach(async () => {
    mine = await plant(subA);
    saved = await measure(subA, mine.id, "2026-10-20", 12);
  });
  const to = (specimen: string, measurement: string, more: Json = {}) => ({
    specimen,
    measurement,
    timeZone: TZ,
    date: "2026-10-21",
    value: 12.5,
    ...more,
  });

  it("US-WAC-08 value and day change by name and day; id, quality, note and rater stay", async () => {
    const r = await tool(subA, "correct_measurement", to(mine.name, "2026-10-20"));
    expect(r.error).toBe(false);
    const after = { ...saved, date: "2026-10-21", value: 12.5 };
    expect(r.body).toMatchObject({
      mode: "written",
      operation: "measurement.correct",
      before: saved,
      after,
      dataFields: ["result.note", "before.note", "after.note"],
    });
    expect(await rowsOf(subA, mine.id)).toEqual([after]);
    // FR-KI-19: the log names the write, not the note or the value.
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"] as Json[];
    const entries = log.filter((e) => e["operation"] === "correct_measurement");
    expect(entries.map((e) => e["effect"])).toEqual([`written: measurement.correct ${mine.id}`]);
  });

  it("FR-KI-02 the same call again answers the first result, although the day has moved", async () => {
    const input = { ...to(mine.id, "2026-10-20"), idempotencyKey: randomUUID() };
    const first = await tool(subA, "correct_measurement", input);
    const again = await tool(subA, "correct_measurement", input);
    expect(again.error).toBe(false);
    expect(again.body["result"]).toEqual(first.body["result"]);
  });

  it("FR-KI-14 the key of the app's correction repeats it through the tool", async () => {
    const [key, path] = [randomUUID(), `/specimens/${mine.id}/measurements/${saved["id"]}`];
    const form = { timeZone: TZ, date: "2026-10-21", value: 12.5 };
    const viaApp = await call(web(subA), "PUT", path, form, key);
    expect(viaApp.status).toBe(200);
    const input = { ...to(mine.id, saved["id"]), idempotencyKey: key };
    const viaTool = await tool(subA, "correct_measurement", input);
    expect(viaTool.body["result"]).toEqual(viaApp.body);
  });

  it("FR-KI-15 KI-R4 two measurements of one day come back as candidates, nothing changes", async () => {
    await measure(subA, mine.id, "2026-10-20", 14);
    const before = await rowsOf(subA, mine.id);
    const r = await tool(subA, "correct_measurement", to(mine.id, "2026-10-20"));
    expect(codeOf(r)).toBe("ai.reference_ambiguous");
    expect(r.body["error"]["data"]["candidates"]).toHaveLength(2);
    expect(await rowsOf(subA, mine.id)).toEqual(before);
  });

  it("FR-KI-23 P-04 A cannot correct B's measurement, by id or by name, also not as a draft", async () => {
    const [foreign, own] = [await plant(subB), await plant(subD)];
    const theirs = await measure(subB, foreign.id, "2026-10-20", 30);
    const before = (await inbox(subD)).length;
    for (const [sub, specimen, scope] of [
      [subA, mine.id, undefined],
      [subD, own.id, DRAFT],
    ] as const) {
      const send = (input: Json) =>
        tool(sub, "correct_measurement", input, ...(scope ? [scope] : []));
      for (const ref of [foreign.id, foreign.name])
        expect(codeOf(await send(to(ref, theirs["id"])))).toBe("specimen.not_found");
      expect(codeOf(await send(to(specimen, theirs["id"])))).toBe("measurement.not_found");
    }
    expect(await rowsOf(subB, foreign.id)).toEqual([theirs]);
    expect(await inbox(subD)).toHaveLength(before);
  });

  it("US-WAC-08 P-03 a day after today and a value off the grid are refused; quality and note are no arguments", async () => {
    for (const more of [{ date: TOMORROW }, { value: 12.3 }, { quality: "healthy" }, { note: "x" }])
      expect(codeOf(await tool(subA, "correct_measurement", to(mine.id, "2026-10-20", more)))).toBe(
        "input.invalid",
      );
    expect(await rowsOf(subA, mine.id)).toEqual([saved]);
  });
});

describe("US-KI-14 US-KI-09 a drafted correction waits for the keeper", () => {
  const correction = (specimen: string, more: Json = {}) => ({
    specimen,
    measurement: "2026-10-20",
    timeZone: TZ,
    date: "2026-10-21",
    value: 12.5,
    ...more,
  });

  it("US-KI-09 the inbox shows what stands there and what adopting writes; then it is written", async () => {
    const own = await plant(subD);
    const saved = await measure(subD, own.id, "2026-10-20", 12);
    const r = await tool(subD, "correct_measurement", correction(own.id), DRAFT);
    expect(r.body).toMatchObject({ mode: "draft", stepUp: { right: "write" } });
    expect(await rowsOf(subD, own.id)).toEqual([saved]);
    const id = r.body["draft"]["id"];
    expect(await inboxRow(subD, id)).toMatchObject({
      plantName: own.name,
      measurement: { date: "2026-10-20", value: 12 },
      content: { date: "2026-10-21", value: 12.5 },
    });
    expect((await adopt(subD, id)).status).toBe(200);
    expect(await rowsOf(subD, own.id)).toEqual([{ ...saved, date: "2026-10-21", value: 12.5 }]);
    expect(await inboxRow(subD, id)).not.toHaveProperty("measurement");
  });

  it("US-KI-03 a day after today becomes no draft", async () => {
    const own = await plant(subD);
    await measure(subD, own.id, "2026-10-20", 12);
    const before = (await inbox(subD)).length;
    const input = correction(own.id, { date: TOMORROW });
    expect(codeOf(await tool(subD, "correct_measurement", input, DRAFT))).toBe("input.invalid");
    expect(await inbox(subD)).toHaveLength(before);
  });
});
