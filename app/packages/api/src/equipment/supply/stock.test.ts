import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-SUB-01 through the API (real PostgreSQL): catalog, own stock, rebuy through the wishlist, needs, isolation (P-04).
let pool: Pool;
let admin: Pool;
const subA = `sub1-${randomUUID()}`;
const subB = `sub1-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  sub: string,
  method: string,
  path: string,
  body?: unknown,
  key: string = randomUUID(),
): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer valid:${sub}`,
  };
  if (method !== "GET") headers["idempotency-key"] = key;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

type Component = { id: string; name: string; own: boolean };
type Entry = { id: string; name: string; supply: string; componentName: string };
const read = async (sub: string) =>
  (await call(sub, "GET", "/equipment/substrate")).body as {
    components: Component[];
    stock: Entry[];
  };
const component = async (name: string) => {
  const found = (await read(subA)).components.find((c) => c.name === name);
  if (!found) throw new Error(`no component ${name}`);
  return found.id;
};
const timeZone = "Europe/Berlin";
const add = async (sub: string, componentId: string) =>
  call(sub, "POST", "/equipment/substrate", { componentId, timeZone });
const level = (sub: string, id: string, supply: string) =>
  call(sub, "POST", `/equipment/substrate/${id}/supply`, { supply, timeZone });

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({ reviewer, pool });
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await admin.end();
  await pool.end();
});

describe("US-SUB-01 the substrate stock through the API", () => {
  it("US-SUB-01 lists the catalog and adds a component to the stock as available, once", async () => {
    const perlite = await component("Perlite");
    const key = randomUUID();
    const input = { componentId: perlite, timeZone };
    const first = await call(subA, "POST", "/equipment/substrate", input, key);
    expect(first.status).toBe(201);
    expect(first.body["entry"]).toMatchObject({ supply: "available" });
    const replay = await call(subA, "POST", "/equipment/substrate", input, key);
    expect(replay.body["entry"].id).toBe(first.body["entry"].id);
    const again = await add(subA, perlite);
    expect(again.status).toBe(409);
    expect(again.body["error"].code).toBe("component_stock.already_in_stock");
    expect((await read(subA)).stock.map((e) => e.componentName)).toContain("Perlite");
  });

  it("US-SUB-01 refuses an unknown component, level and stock entry with stable codes", async () => {
    const unknown = await add(subA, randomUUID());
    expect(unknown.status).toBe(404);
    expect(unknown.body["error"].code).toBe("substrate_component.not_found");
    const entry = (await add(subA, await component("Akadama"))).body["entry"] as Entry;
    const bad = await level(subA, entry.id, "plenty");
    expect(bad.status).toBe(400);
    const missing = await call(subA, "DELETE", `/equipment/substrate/${randomUUID()}`);
    expect(missing.status).toBe(404);
    expect(missing.body["error"].code).toBe("component_stock.not_found");
  });

  it("US-SUB-01 sets the supply, edits the details and removes the entry", async () => {
    const entry = (await add(subA, await component("Seramis"))).body["entry"] as Entry;
    const path = `/equipment/substrate/${entry.id}`;
    const low = await level(subA, entry.id, "low");
    expect(low.status).toBe(200);
    expect(low.body).toMatchObject({
      entry: { supply: "low" },
      previous: { supply: "available" },
    });
    const saved = await call(subA, "PUT", path, { manufacturer: "Westland", priceEur: 7.5 });
    expect(saved.status).toBe(200);
    expect((await read(subA)).stock.find((e) => e.id === entry.id)).toMatchObject({
      supply: "low",
      manufacturer: "Westland",
      priceEur: 7.5,
    });
    expect((await call(subA, "DELETE", path)).status).toBe(200);
    expect((await read(subA)).stock.map((e) => e.id)).not.toContain(entry.id);
  });

  it("P-04 another account neither sees nor changes a stock entry", async () => {
    const entry = (await add(subA, await component("Zeolith"))).body["entry"] as Entry;
    const path = `/equipment/substrate/${entry.id}`;
    expect((await read(subB)).stock).toEqual([]);
    const supply = await level(subB, entry.id, "empty");
    expect(supply.status).toBe(404);
    expect((await call(subB, "PUT", path, { note: "x" })).status).toBe(404);
    expect((await call(subB, "DELETE", path)).status).toBe(404);
    expect((await read(subA)).stock.find((e) => e.id === entry.id)).toMatchObject({
      supply: "available",
    });
  });

  it("US-SUB-01 · P-04 a PUT with a foreign id in the body is refused and changes nothing", async () => {
    const own = (await add(subA, await component("Lavagestein"))).body["entry"] as Entry;
    const foreign = (await add(subB, await component("Pinienrinde"))).body["entry"] as Entry;
    const before = [await read(subA), await read(subB)];
    const path = `/equipment/substrate/${own.id}`;
    const res = await call(subA, "PUT", path, { id: foreign.id, note: "x" });
    expect(res.status).toBe(400);
    expect(res.body["error"]).toMatchObject({ code: "input.invalid", details: [{ field: "id" }] });
    expect([await read(subA), await read(subB)]).toEqual(before);
  });
});

describe("US-SUB-01 rebuy through the wishlist and needs", () => {
  it("US-SUB-01 an empty component is needed; its wish is bought straight back into the stock", async () => {
    const pumice = await component("Bims");
    const entry = (await add(subA, pumice)).body["entry"] as Entry;
    await level(subA, entry.id, "empty");
    const needed = await call(subA, "GET", "/equipment/needs");
    expect(JSON.stringify(needed.body)).toContain(entry.id);

    const wish = await call(subA, "POST", "/equipment/wishes", {
      equipmentType: "Substrate",
      name: "Bims",
      componentId: pumice,
    });
    expect(wish.status).toBe(201);
    const bought = await call(subA, "POST", `/equipment/wishes/${wish.body["wish"].id}/buy`);
    expect(bought.status).toBe(200);
    expect((await read(subA)).stock.find((e) => e.id === entry.id)).toMatchObject({
      supply: "available",
    });
    const equipment = await call(subA, "GET", "/equipment");
    expect((equipment.body["equipment"] as { type: string }[]).map((e) => e.type)).not.toContain(
      "Substrate",
    );
  });
});
