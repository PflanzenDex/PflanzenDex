import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";

// US-ACH-05 · DS-54: the plant card carries the growth since the first reading, so the plant page paints it with the rest
// (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool; // superuser fixture pool: cleanup (QG-D1)
const run = randomUUID()
  .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
  .replace(/-/g, "")
  .slice(0, 10);
const subA = `ach05c-${randomUUID()}`;
const subB = `ach05c-${randomUUID()}`;
const reviewer: NonNullable<AppOptions["reviewer"]> = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
let plant: string;
const TIME_ZONE = "timeZone=Europe%2FBerlin";

async function call(sub: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer valid:${sub}`,
  };
  if (method !== "GET") headers["idempotency-key"] = randomUUID();
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const card = (sub: string) => call(sub, "GET", `/specimens/${plant}/card?${TIME_ZONE}`);
const listed = async (sub: string) =>
  (await call(sub, "GET", `/specimens/cards?${TIME_ZONE}`)).body["cards"] as Record<
    string,
    unknown
  >[];
const measure = (value: number, date: string) =>
  call(subA, "POST", `/specimens/${plant}/measurements`, {
    timeZone: "Europe/Berlin",
    value,
    date,
    quality: "healthy",
  });

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool, clock: () => new Date("2026-10-02T10:00:00Z") });
  const species = await call(subA, "POST", "/species", {
    latinName: `Zuwachs${run} test`,
    germanName: `Zuwachs ${run}`,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
  });
  const created = await call(subA, "POST", "/specimens", {
    speciesId: species.body["id"],
    timeZone: "Europe/Berlin",
  });
  plant = created.body["id"] as string;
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

describe("US-ACH-05 the growth figure on the plant cards", () => {
  const FIGURE = { since: "2026-01-02", growth: 3 };

  it("US-ACH-05 · P-08 one reading: the card has no figure", async () => {
    expect((await measure(22, "2026-01-02")).status).toBe(201);
    expect((await card(subA)).body).not.toHaveProperty("growthFigure");
  });

  it("US-ACH-05 · DS-54 with a growth moment the card and the list card carry the figure", async () => {
    await measure(23, "2026-05-01");
    await measure(25, "2026-09-01");
    expect((await card(subA)).body["growthFigure"]).toEqual(FIGURE);
    expect((await listed(subA))[0]?.["growthFigure"]).toEqual(FIGURE);
  });

  it("US-ACH-05 · P-04 another account sees neither the card nor the figure", async () => {
    expect((await card(subB)).status).toBe(404);
    expect(await listed(subB)).toEqual([]);
  });

  it("US-ACH-05 · US-ACH-08 calm mode takes the figure off the cards, and switching it off brings it back", async () => {
    const calm = (calmMode: boolean) =>
      call(subA, "PUT", "/achievements/settings/calm-mode", { calmMode });
    await calm(true);
    expect((await card(subA)).body).not.toHaveProperty("growthFigure");
    expect((await listed(subA))[0]).not.toHaveProperty("growthFigure");
    await calm(false);
    expect((await card(subA)).body["growthFigure"]).toEqual(FIGURE);
  });

  it("US-ACH-05 the figure follows the readings: a later reading that does not grow takes it off", async () => {
    await measure(25, "2026-09-30");
    expect((await card(subA)).body).not.toHaveProperty("growthFigure");
  });
});
