import { randomUUID } from "node:crypto";
import { DraftsPostgres, migrate, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ai, clientApp, DRAFT, web, type ClientApp, type Json } from "./client-writes-test-helpers";

// US-KI-09, P-03, P-10 (issue 3540): the content of an AI draft holds only the fields its type takes. A field the type does
// not take, and a field the server sets itself (`aiSuggestion`), is refused with `input.invalid` that names it, over the
// tool and over the route, and stores nothing. A draft stored before this rule stays listed and adoptable.
let pool: Pool;
let app: ClientApp;
const tag = randomUUID()
  .replace(/[0-9-]/g, "")
  .slice(0, 8);
const sub = `ki09-fields-${randomUUID()}`;
const SOURCE = "https://example.test/source";
const TZ = "Europe/Berlin";
const speciesContent = {
  latinName: `Kifields${tag} vera`,
  germanName: `Kifields ${tag}`,
  difficulty: 2,
  standardLevel: 3,
  lightDemandLux: 40000,
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  successCriteria: "Dichte, flache Rosette.",
  source: SOURCE,
};
const photoContent = { measurementId: randomUUID(), quality: "healthy", note: "Frisch." };
const discoverContent = { species: `Kifields${tag} alpha`, decision: "yes", timeZone: TZ };
const wishContent = { name: `Hoya${tag} carnosa` };
/** One valid content per draft type; the refusals add a field to it. */
const valid: { type: string; content: Json }[] = [
  { type: "species", content: speciesContent },
  { type: "photo_assessment", content: photoContent },
  { type: "discover_decision", content: discoverContent },
  { type: "wish", content: wishContent },
];

/** The keeper's open drafts. */
const inbox = async () => (await app.call(web(sub), "GET", "/ai/drafts")).body["drafts"] as Json[];
/** A delivery over the MCP tool `propose_draft`. */
const propose = (type: string, content: Json) =>
  app.tool(sub, "propose_draft", { type, source: SOURCE, content }, DRAFT);
/** A delivery over the route `POST /mcp/drafts`. */
const deliver = (type: string, content: Json) =>
  app.call(ai(sub, DRAFT), "POST", "/mcp/drafts", { type, source: SOURCE, content });

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  app = clientApp(pool);
  await app.call(web(sub), "GET", "/account");
  await app.allow(sub, "drafts");
});
afterAll(async () => {
  await pool.end();
});

describe("US-KI-09 P-03 P-10 issue 3540 the content of a draft holds only the fields its type takes", () => {
  it.each(valid)(
    "US-KI-09 issue 3540 stores a $type delivery that holds only its fields",
    async ({ type, content }) => {
      const before = (await inbox()).length;
      const r = await propose(type, content);
      expect(r.error).toBe(false);
      expect(r.body["created"]).toBe(true);
      const rows = await inbox();
      expect(rows).toHaveLength(before + 1);
      expect(rows.some((row) => row["type"] === type)).toBe(true);
    },
  );

  it.each(valid)(
    "US-KI-09 P-03 issue 3540 refuses a $type with a field it does not take over the tool, names it and stores nothing",
    async ({ type, content }) => {
      const before = (await inbox()).length;
      const r = await propose(type, { ...content, colour: "rot" });
      expect(r.error).toBe(true);
      expect(r.body["error"]).toMatchObject({
        code: "input.invalid",
        details: [{ field: "colour", code: "input.invalid" }],
      });
      expect(await inbox()).toHaveLength(before);
    },
  );

  it.each(valid)(
    "US-KI-09 P-03 issue 3540 refuses a $type with a field it does not take over the route with 400, names it and stores nothing",
    async ({ type, content }) => {
      const before = (await inbox()).length;
      const r = await deliver(type, { ...content, colour: "rot" });
      expect(r.status).toBe(400);
      expect(r.body["error"]).toMatchObject({
        code: "input.invalid",
        details: [{ field: "colour", code: "input.invalid" }],
      });
      expect(await inbox()).toHaveLength(before);
    },
  );

  it("US-KI-09 P-03 issue 3540 refuses the field aiSuggestion that a client sends for a photo assessment, the server sets it", async () => {
    const before = (await inbox()).length;
    const r = await propose("photo_assessment", { ...photoContent, aiSuggestion: false });
    expect(r.error).toBe(true);
    expect(r.body["error"]).toMatchObject({
      code: "input.invalid",
      details: [{ field: "aiSuggestion", code: "input.invalid" }],
    });
    expect(await inbox()).toHaveLength(before);
  });

  it("US-KI-09 issue 3540 a draft stored before the rule, with a field its type does not take, stays listed and adopts", async () => {
    const [account] = (await pool.query("select id from account where subject = $1", [sub])).rows;
    const [connection] = (await app.call(web(sub), "GET", "/ai/connections")).body["connections"];
    const stored = await new DraftsPostgres(pool).create(
      account.id,
      {
        connectionId: connection.id,
        type: "wish",
        reference: null,
        content: { ...wishContent, name: `Hoya${tag} legacy`, colour: "rot" },
        contentKey: `legacy-${tag}`,
        source: SOURCE,
      },
      // The routes of the app read the real clock (`ai-routes.ts`): an older draft would be expired at adoption.
      new Date(),
    );
    const id = stored.draft.id;
    expect((await inbox()).some((row) => row["id"] === id)).toBe(true);
    const adopted = await app.call(web(sub), "POST", `/ai/drafts/${id}/adopt`, {});
    expect(adopted.body).toMatchObject({ id, status: "adopted" });
    expect(adopted.status).toBe(200);
    const after = (await inbox()).find((row) => row["id"] === id);
    expect(after?.["status"]).toBe("adopted");
  });
});
