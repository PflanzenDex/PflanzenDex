import { randomUUID } from "node:crypto";
import { LIGHT_WRITES } from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ai,
  clientApp,
  DRAFT,
  web,
  WRITE,
  type ClientApp,
  type Json,
} from "./client-writes-test-helpers";

// US-KI-15, first slice: keeping locations and light zones through the MCP write tools (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
let app: ClientApp;
const subs: string[] = [];
const call: ClientApp["call"] = (...args) => app.call(...args);
const tool: ClientApp["tool"] = (...args) => app.tool(...args);
const zonesOf = async (sub: string) =>
  (await call(web(sub), "GET", "/light-zones")).body["zones"] as Json[];
const locationsOf = async (sub: string) =>
  (await call(web(sub), "GET", "/locations")).body["locations"] as Json[];
const placesOf = async (sub: string) => [await zonesOf(sub), await locationsOf(sub)];

/** A new account whose client may do `rights`; without places, as after the sign-up. */
async function account(rights: "drafts" | "write") {
  const sub = `ki15-${randomUUID()}`;
  subs.push(sub);
  await call(web(sub), "GET", "/account");
  await app.allow(sub, rights);
  return sub;
}
/** Three zones and one location "Regal" in the second one, named after `who`. */
async function places(sub: string, who: string) {
  const zone = async (name: string, luxCeiling: number, more: Json = {}) =>
    (await call(web(sub), "POST", "/light-zones", { name, luxCeiling, ...more })).body;
  const cutting = await zone(`Anzucht ${who}`, 1500);
  const window = await zone(`Fenster ${who}`, 15000, { ppfd: 300, daylight: true });
  const lamp = await zone(`Lampe ${who}`, 100000);
  const shelf = (
    await call(web(sub), "POST", "/locations", {
      name: `Regal ${who}`,
      kind: "outdoor",
      lightZoneId: window["id"],
    })
  ).body;
  return { cutting, window, lamp, shelf };
}
let subA: string;
let subB: string;
let A: Awaited<ReturnType<typeof places>>;
let B: Awaited<ReturnType<typeof places>>;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = clientApp(pool);
});
beforeEach(async () => {
  subA = await account("write");
  subB = await account("write");
  A = await places(subA, "anna");
  B = await places(subB, "bernd");
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [subs]);
  await pool.end();
  await admin.end();
});

describe("US-KI-15 locations and light zones through the AI client", () => {
  it("US-KI-15 create_location with the zone by number or by name runs at once and shows the new location", async () => {
    const r = await tool(subA, "create_location", {
      name: "Sideboard",
      kind: "indoor",
      lightZone: "3",
    });
    expect(r.error).toBe(false);
    expect(r.body).toMatchObject({
      mode: "written",
      operation: "location.set_up",
      before: [],
      after: [{ name: "Sideboard", kind: "indoor", lightZone: { id: A.lamp["id"], number: 3 } }],
    });
    const named = await tool(subA, "create_location", {
      name: "Brett",
      kind: "indoor",
      lightZone: "Fenster anna",
    });
    expect(named.body["result"]["lightZoneId"]).toBe(A.window["id"]);
    expect((await locationsOf(subA)).map((l) => l["name"]).sort()).toEqual([
      "Brett",
      "Regal anna",
      "Sideboard",
    ]);
  });

  it("US-KI-15 update_location changes only what the call names; null takes the zone away", async () => {
    const renamed = await tool(subA, "update_location", { location: "Regal anna", name: "Bad" });
    expect(renamed.body).toMatchObject({
      operation: "location.update",
      before: [{ id: A.shelf["id"], name: "Regal anna" }],
      after: [
        { id: A.shelf["id"], name: "Bad", kind: "outdoor", lightZone: { id: A.window["id"] } },
      ],
    });
    const cleared = await tool(subA, "update_location", { location: "Bad", lightZone: null });
    expect(cleared.body["after"]).toMatchObject([
      { name: "Bad", kind: "outdoor", lightZone: null },
    ]);
  });

  it("US-KI-15 create_light_zone places the zone by its lux ceiling and shows the zones that got another number", async () => {
    const r = await tool(subA, "create_light_zone", { name: "Mittel", luxCeiling: 50000 });
    expect(r.body).toMatchObject({
      operation: "light_zone.create",
      before: [{ id: A.lamp["id"], number: 3 }],
      after: [
        { name: "Mittel", number: 3, luxCeiling: 50000, ppfd: null, daylight: false },
        { id: A.lamp["id"], number: 4 },
      ],
    });
  });

  it("US-KI-15 update_light_zone by number keeps lux ceiling, PPFD and the daylight mark that the call does not name", async () => {
    const renamed = await tool(subA, "update_light_zone", { lightZone: "2", name: "Südfenster" });
    expect(renamed.body).toMatchObject({
      operation: "light_zone.update",
      after: [
        { id: A.window["id"], name: "Südfenster", luxCeiling: 15000, ppfd: 300, daylight: true },
      ],
    });
    const cleared = await tool(subA, "update_light_zone", {
      lightZone: "Südfenster",
      ppfd: null,
      daylight: false,
    });
    expect(cleared.body["after"]).toMatchObject([
      { luxCeiling: 15000, ppfd: null, daylight: false },
    ]);
  });

  it("US-KI-15 US-LIC-05 the defaults: four zones, then the first location in the second zone; never over existing ones", async () => {
    const empty = await account("write");
    const zones = await tool(empty, "apply_default_light_zones", {});
    expect(zones.body).toMatchObject({ operation: "light_zone.default", before: [] });
    expect(zones.body["after"].map((z: Json) => z["number"])).toEqual([1, 2, 3, 4]);
    const location = await tool(empty, "apply_default_locations", {});
    expect(location.body).toMatchObject({
      operation: "location.default",
      after: [{ name: "Zuhause", lightZone: { number: 2 } }],
    });
    const before = await placesOf(empty);
    const again = await tool(empty, "apply_default_light_zones", {});
    expect(again.body["error"]["code"]).toBe("light_zone.not_empty");
    const more = await tool(empty, "apply_default_locations", {});
    expect(more.body["error"]["code"]).toBe("location.not_empty");
    expect(await placesOf(empty)).toEqual(before);
  });

  it("US-KI-15 errors are the form's codes, an unknown reference names the nearest, several hits name the candidates", async () => {
    const code = async (name: string, args: Json) =>
      (await tool(subA, name, args)).body["error"]["code"];
    const taken = { name: "Regal anna", kind: "indoor" };
    expect(await code("create_location", taken)).toBe("location.name_taken");
    expect(await code("create_light_zone", { name: "Lampe anna", luxCeiling: 5 })).toBe(
      "light_zone.name_taken",
    );
    expect(await code("update_light_zone", { lightZone: "2", luxCeiling: 0 })).toBe(
      "input.invalid",
    );
    const unknown = await tool(subA, "create_location", {
      name: "Neu",
      kind: "indoor",
      lightZone: "Kellerzone",
    });
    expect(unknown.body["error"]).toMatchObject({
      code: "light_zone.not_found",
      data: { nearest: expect.arrayContaining(["Lampe anna"]) },
    });
    expect(await code("update_light_zone", { lightZone: "anna", name: "X" })).toBe(
      "ai.reference_ambiguous",
    );
    expect(await locationsOf(subA)).toHaveLength(1);
  });

  it("US-KI-15 with 'read' only nothing is written: 403 (KI-R8), and a call without a key is refused", async () => {
    const read = await call(ai(subA, "pflanzen:read"), "POST", "/mcp/locations", {
      name: "Neu",
      kind: "indoor",
    });
    expect(read.status).toBe(403);
    const noKey = await call(
      ai(subA),
      "POST",
      "/mcp/light-zones",
      { name: "N", luxCeiling: 9 },
      "",
    );
    expect(noKey.body["error"]["code"]).toBe("idempotency.key_missing");
  });

  it("FR-KI-19 every write is logged with the operation and ids, a refusal with its code, never content", async () => {
    await tool(subA, "update_location", { location: "Regal anna", name: "Geheimort" });
    await tool(subA, "update_location", { location: "Kellerbord", name: "X" });
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"] as Json[];
    const effects = log.filter((e) => e["operation"] === "update_location");
    expect(effects.map((e) => e["effect"])).toEqual([
      "refused: location.not_found",
      `written: location.update ${A.shelf["id"]}`,
    ]);
    expect(JSON.stringify(log)).not.toContain("Geheimort");
  });
});

describe("US-KI-15 issue 3406 parallel changes and retries", () => {
  it("US-KI-15 P-10 parallel changes of different fields of one location are both kept", async () => {
    for (const round of [1, 2, 3, 4, 5]) {
      await tool(subA, "update_location", { location: A.shelf["id"], lightZone: null });
      const name = `Regal ${round}`;
      const done = await Promise.all([
        tool(subA, "update_location", { location: A.shelf["id"], name }),
        tool(subA, "update_location", { location: A.shelf["id"], lightZone: "3" }),
      ]);
      expect(done.map((r) => r.body["mode"])).toEqual(["written", "written"]);
      expect(await locationsOf(subA)).toMatchObject([
        { name, kind: "outdoor", lightZoneId: A.lamp["id"] },
      ]);
    }
  });

  it("US-KI-15 P-10 parallel changes of different fields of one light zone are all kept", async () => {
    const id = A.window["id"];
    for (const round of [1, 2, 3, 4, 5]) {
      const want = { name: `Fenster ${round}`, luxCeiling: 15000 + round, ppfd: 300 + round };
      const daylight = round % 2 === 0;
      await Promise.all(
        [
          { name: want.name },
          { luxCeiling: want.luxCeiling },
          { ppfd: want.ppfd },
          { daylight },
        ].map((change) => tool(subA, "update_light_zone", { lightZone: id, ...change })),
      );
      expect((await zonesOf(subA)).find((z) => z["id"] === id)).toMatchObject({
        ...want,
        daylight,
      });
    }
  });

  it("US-QS-03 US-KI-15 a retry of a rename by name gets the first answer, not location.not_found", async () => {
    const args = { location: "Regal anna", name: "Bad", idempotencyKey: randomUUID() };
    const first = await tool(subA, "update_location", args);
    const again = await tool(subA, "update_location", args);
    expect(first.error).toBe(false);
    expect(again).toEqual(first);
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"] as Json[];
    expect(log[0]?.["effect"]).toBe("repeated: location.update");
  });

  it("US-QS-03 US-KI-15 a retry after the keeper changed another field gets the first answer and writes nothing", async () => {
    const args = { location: A.shelf["id"], name: "Bad", idempotencyKey: randomUUID() };
    const first = await tool(subA, "update_location", args);
    const own = { name: "Küche", kind: "indoor", lightZoneId: null };
    await call(web(subA), "PUT", `/locations/${A.shelf["id"]}`, own);
    expect(await tool(subA, "update_location", args)).toEqual(first);
    expect(await locationsOf(subA)).toMatchObject([own]);
  });

  it("FR-KI-15 US-KI-15 a number that is no zone is light_zone.not_found and changes no zone with that digit in its name", async () => {
    await tool(subA, "update_light_zone", { lightZone: "3", name: "LED 5000K" });
    const before = await placesOf(subA);
    const r = await tool(subA, "update_light_zone", { lightZone: "5", name: "Falsch" });
    expect(r.body["error"]["code"]).toBe("light_zone.not_found");
    expect(await placesOf(subA)).toEqual(before);
  });
});

describe("US-KI-15 with 'create drafts' only", () => {
  let subD: string;
  let D: Awaited<ReturnType<typeof places>>;
  beforeEach(async () => {
    subD = await account("drafts");
    D = await places(subD, "dora");
  });
  const adopt = (id: string) => call(web(subD), "POST", `/ai/drafts/${id}/adopt`, {});

  it("US-KI-15 US-KI-07 each write becomes a draft with a step-up request, and nothing is written", async () => {
    const before = await placesOf(subD);
    const args: Record<(typeof LIGHT_WRITES)[number], Json> = {
      create_location: { name: "Neu", kind: "indoor", lightZone: "2" },
      update_location: { location: "Regal dora", name: "Bad" },
      create_light_zone: { name: "Mittel", luxCeiling: 50000 },
      update_light_zone: { lightZone: "2", name: "Süd" },
      apply_default_light_zones: {},
      apply_default_locations: {},
    };
    for (const name of LIGHT_WRITES) {
      const r = await tool(subD, name, args[name], DRAFT);
      expect([name, r.error]).toEqual([name, false]);
      expect(r.body).toMatchObject({
        mode: "draft",
        draft: { type: name },
        stepUp: { right: "write", scope: WRITE },
      });
    }
    expect(await placesOf(subD)).toEqual(before);
  });

  it("US-KI-15 P-10 a rename adopted later keeps the zone the keeper chose in the meantime", async () => {
    const r = await tool(subD, "update_location", { location: "Regal dora", name: "Bad" }, DRAFT);
    expect(r.body["draft"]["content"]).toEqual({ id: D.shelf["id"], name: "Bad" });
    const inbox = await call(web(subD), "GET", "/ai/drafts");
    expect(inbox.body["drafts"][0]).toMatchObject({
      type: "update_location",
      placeName: "Regal dora",
    });
    await call(web(subD), "PUT", `/locations/${D.shelf["id"]}`, {
      name: "Regal dora",
      kind: "indoor",
      lightZoneId: D.lamp["id"],
    });
    expect((await adopt(r.body["draft"]["id"])).status).toBe(200);
    expect(await locationsOf(subD)).toEqual([
      { id: D.shelf["id"], name: "Bad", kind: "indoor", lightZoneId: D.lamp["id"] },
    ]);
  });

  it("US-KI-15 KI-R3 the inbox carries every value a draft sets, the light zone by its name", async () => {
    const zone = { lightZone: "2", name: "Süd", luxCeiling: 1, ppfd: null, daylight: false };
    await tool(subD, "update_light_zone", zone, DRAFT);
    await tool(subD, "create_location", { name: "Neu", kind: "outdoor", lightZone: "3" }, DRAFT);
    const [location, changed] = (await call(web(subD), "GET", "/ai/drafts")).body["drafts"];
    expect(location).toMatchObject({
      content: { name: "Neu", kind: "outdoor", lightZoneId: D.lamp["id"] },
      lightZoneName: "Lampe dora",
    });
    expect(changed).toMatchObject({
      placeName: "Fenster dora",
      content: { name: "Süd", luxCeiling: 1, ppfd: null, daylight: false },
    });
  });

  it("US-KI-15 a change drafted for a location that is gone is refused on adoption and stays open", async () => {
    const r = await tool(subD, "update_location", { location: "Regal dora", name: "Bad" }, DRAFT);
    await call(web(subD), "DELETE", `/locations/${D.shelf["id"]}`);
    const done = await adopt(r.body["draft"]["id"]);
    expect(done.body["error"]["code"]).toBe("location.not_found");
    const inbox = await call(web(subD), "GET", "/ai/drafts");
    expect(inbox.body["drafts"][0]).toMatchObject({ status: "open", placeName: null });
  });

  it("US-KI-15 P-03 a draft that the form would refuse is not stored", async () => {
    const r = await tool(subD, "update_light_zone", { lightZone: "2", luxCeiling: 0 }, DRAFT);
    expect(r.body["error"]).toMatchObject({
      code: "input.invalid",
      details: [{ field: "luxCeiling" }],
    });
    expect((await call(web(subD), "GET", "/ai/drafts")).body["drafts"]).toEqual([]);
  });

  it.each(LIGHT_WRITES)(
    "US-KI-15 %s arises only through its tool: propose_draft refuses the type",
    async (type) => {
      const r = await call(ai(subD, DRAFT), "POST", "/mcp/drafts", {
        type,
        source: "https://example.test/change",
        content: { name: "Neu", kind: "indoor", luxCeiling: 5 },
      });
      expect(r.body["error"]).toMatchObject({
        code: "input.invalid",
        details: [{ field: "type" }],
      });
      const types = await call(ai(subD, "pflanzen:read"), "GET", "/mcp/draft-types");
      expect(types.body["types"]).not.toContain(type);
    },
  );
});

describe("FR-KI-14 US-KI-15 the tool and the app route run the same operation", () => {
  // The idempotency key is kept per operation: a tool call with the key of an app call is that call's repeat.
  it("FR-KI-14 US-KI-15 a create with the app's key answers the app's row and adds none", async () => {
    const key = randomUUID();
    const location = { name: "Doppelt", kind: "indoor", lightZoneId: A.lamp["id"] };
    const own = await call(web(subA), "POST", "/locations", location, key);
    const l = await tool(subA, "create_location", {
      name: "Doppelt",
      kind: "indoor",
      lightZone: "3",
      idempotencyKey: key,
    });
    expect(l.body["result"]).toEqual(own.body);
    const zone = { name: "Doppelzone", luxCeiling: 50000 };
    const made = await call(web(subA), "POST", "/light-zones", zone, key);
    const z = await tool(subA, "create_light_zone", { ...zone, idempotencyKey: key });
    expect(z.body["result"]).toEqual(made.body);
    expect([(await zonesOf(subA)).length, (await locationsOf(subA)).length]).toEqual([4, 2]);
  });

  it("FR-KI-14 US-KI-15 a change with the app's key answers the app's result", async () => {
    const key = randomUUID();
    const path = `/locations/${A.shelf["id"]}`;
    const location = { name: "Eins", kind: "outdoor", lightZoneId: A.window["id"] };
    const own = await call(web(subA), "PUT", path, location, key);
    const l = await tool(subA, "update_location", {
      location: A.shelf["id"],
      name: "Eins",
      idempotencyKey: key,
    });
    expect([l.error, l.body["result"]]).toEqual([false, own.body]);
    // Another content under the same key is a conflict of the one operation, so the key space is shared.
    const other = await tool(subA, "update_location", {
      location: A.shelf["id"],
      name: "Zwei",
      idempotencyKey: key,
    });
    expect(other.body["error"]["code"]).toBe("idempotency.key_conflict");
    const zone = { name: "Licht", luxCeiling: 15000, ppfd: 300 };
    const changed = await call(web(subA), "PUT", `/light-zones/${A.window["id"]}`, zone, key);
    const z = await tool(subA, "update_light_zone", {
      lightZone: "2",
      name: "Licht",
      idempotencyKey: key,
    });
    expect([z.error, z.body["result"]]).toEqual([false, changed.body]);
  });

  it("FR-KI-14 US-KI-15 the defaults with the app's key answer the app's result, not 'not empty'", async () => {
    const empty = await account("write");
    const key = randomUUID();
    const zones = await call(web(empty), "POST", "/light-zones/defaults", {}, key);
    const z = await tool(empty, "apply_default_light_zones", { idempotencyKey: key });
    expect(z.body["result"]).toEqual(zones.body["zones"]);
    const location = await call(web(empty), "POST", "/locations/defaults", {}, key);
    const l = await tool(empty, "apply_default_locations", { idempotencyKey: key });
    expect(l.body["result"]).toEqual(location.body);
  });
});

describe("FR-KI-23 US-KI-15 tenant isolation of every write tool", () => {
  /** Per tool the calls of A that name something of B, and the refusal; a tool without a reference names nothing. */
  const foreign = (): Record<(typeof LIGHT_WRITES)[number], readonly [Json, string][]> => {
    const zone = [B.window["id"], "Fenster bernd"];
    const at = { name: "Neu", kind: "indoor" };
    return {
      create_location: zone.map((lightZone) => [{ ...at, lightZone }, "light_zone.not_found"]),
      update_location: [
        ...[B.shelf["id"], "Regal bernd"].map((location): [Json, string] => [
          { location, name: "Fremd" },
          "location.not_found",
        ]),
        ...zone.map((lightZone): [Json, string] => [
          { location: A.shelf["id"], lightZone },
          "light_zone.not_found",
        ]),
      ],
      create_light_zone: [],
      update_light_zone: zone.map((lightZone) => [
        { lightZone, name: "Fremd" },
        "light_zone.not_found",
      ]),
      apply_default_light_zones: [],
      apply_default_locations: [],
    };
  };

  it("FR-KI-23 US-KI-15 A cannot name B's location or light zone by id or by name (not_found), and B's places stay", async () => {
    const [mine, theirs] = [await placesOf(subA), await placesOf(subB)];
    for (const [name, calls] of Object.entries(foreign()))
      for (const [args, code] of calls) {
        const r = await tool(subA, name, args);
        expect([name, r.body["error"]["code"]]).toEqual([name, code]);
        expect(JSON.stringify(r.body)).not.toContain("bernd");
      }
    expect([await placesOf(subA), await placesOf(subB)]).toEqual([mine, theirs]);
  });

  it("FR-KI-23 US-KI-15 creating and applying the defaults writes to the own account only, also under a name B uses", async () => {
    const theirs = await placesOf(subB);
    const empty = await account("write");
    for (const [name, args] of [
      ["create_light_zone", { name: "Fenster bernd", luxCeiling: 700 }],
      ["create_location", { name: "Regal bernd", kind: "indoor" }],
    ] as const)
      expect((await tool(subA, name, args)).error).toBe(false);
    for (const name of ["apply_default_light_zones", "apply_default_locations"]) {
      const r = await tool(empty, name, {});
      expect([name, r.error]).toEqual([name, false]);
    }
    expect(await placesOf(subB)).toEqual(theirs);
  });

  it("FR-KI-23 US-KI-15 a connection of A cannot reach a draft of B, and B's inbox names only B's places", async () => {
    const r = await tool(subB, "update_location", { location: "Regal bernd", name: "Bad" }, DRAFT);
    const path = `/ai/drafts/${r.body["draft"]["id"]}/adopt`;
    expect((await call(web(subA), "POST", path, {})).body["error"]["code"]).toBe(
      "ai.draft_not_found",
    );
    expect((await call(web(subA), "GET", "/ai/drafts")).body["drafts"]).toEqual([]);
  });
});
