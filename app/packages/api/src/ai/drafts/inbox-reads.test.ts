import { randomUUID } from "node:crypto";
import { migrate, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { countingPool, type CountingPool } from "../../count-queries";
import { clientApp, DRAFT, web, type ClientApp, type Json } from "./client-writes-test-helpers";

// US-KI-09, NFR-12 (issue 3450): the reads of the drafts inbox do not grow with the number of drafts. The statements of
// `GET /ai/drafts` are counted on the real database (`make db-up`).
let pool: Pool;
let counter: CountingPool;
let app: ClientApp;
const tag = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
const sub = `ki09-reads-${randomUUID()}`;
const species = `Kireads${tag} vera`;
const TZ = "Europe/Berlin";

/** The inbox and the statements its read sends, the sign-in included. */
async function inbox() {
  counter.reset();
  const { body } = await app.call(web(sub), "GET", "/ai/drafts");
  return { rows: body["drafts"] as Json[], statements: counter.statements().length };
}
const drafted = async (name: string, args: Json) => {
  const r = await app.tool(sub, name, args, DRAFT);
  expect(r.error).toBe(false);
};
const newPlant = (marker: string) => drafted("create_specimen", { species, marker, timeZone: TZ });
const discover = (name: string, decision: "yes" | "no") =>
  drafted("propose_draft", {
    type: "discover_decision",
    source: "https://example.test/source",
    content: { species: name, decision, timeZone: TZ },
  });

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  counter = countingPool(pool);
  app = clientApp(counter.pool);
  await app.call(web(sub), "GET", "/account");
  const own = await app.call(web(sub), "POST", "/species", {
    latinName: species,
    germanName: `Lesezahl ${tag}`,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
  });
  const zone = await app.call(web(sub), "POST", "/light-zones", {
    name: "Hell",
    luxCeiling: 30000,
  });
  const shelf = await app.call(web(sub), "POST", "/locations", {
    name: "Regal",
    kind: "indoor",
    lightZoneId: zone.body["id"],
  });
  await app.call(web(sub), "PUT", `/care-profiles/${own.body["id"]}`, {
    growthLocationId: shelf.body["id"],
  });
  await app.allow(sub, "drafts");
});
afterAll(async () => {
  await pool.end();
});

describe("US-KI-09 NFR-12 the inbox reads do not grow with the number of drafts", () => {
  it("US-KI-09 one drafted new plant and many are read with the same number of statements", async () => {
    await newPlant("m1");
    await inbox(); // the first read of the account may set up what later reads find
    const one = await inbox();
    for (const marker of ["m2", "m3", "m4"]) await newPlant(marker);
    const many = await inbox();
    expect(many.rows.map((r) => r["addedLocationName"])).toEqual(Array(4).fill("Regal"));
    expect(many.statements).toBe(one.statements);
  });

  it("US-KI-09 one Discover draft and many are read with the same number of statements", async () => {
    await discover(`Kireads${tag} alpha`, "yes");
    const one = await inbox();
    await discover(`Kireads${tag} beta`, "no");
    await discover(`Kireads${tag} gamma`, "yes");
    await discover(`Kireads${tag} delta`, "no");
    const many = await inbox();
    expect(many.rows.filter((r) => r["type"] === "discover_decision")).toHaveLength(4);
    expect(many.statements).toBe(one.statements);
  });
});
