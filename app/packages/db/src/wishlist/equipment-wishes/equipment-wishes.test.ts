import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../../kernel/index.ts";
import { EquipmentWishesPostgres, WishesPostgres } from "../index.ts";

// US-EQU-08, DM-WUN-01, P-04: wishes of type equipment per account (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
let eq: EquipmentWishesPostgres;
let plants: WishesPostgres;
const anna = randomUUID();
const ben = randomUUID();
const wish = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  nameKey: name.toLowerCase(),
  equipmentType: "Lamp" as const,
  productId: null,
  priceEur: null,
  componentId: null as string | null,
  ...extra,
});

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  eq = new EquipmentWishesPostgres(pool);
  plants = new WishesPostgres(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

describe("US-EQU-08 equipment wishes in the wish table", () => {
  it("US-EQU-08 stores type, product id and price; the price leaves as a number", async () => {
    const r = await eq.create(anna, wish("Growlight X", { productId: "GL-1", priceEur: 49.9 }));
    expect(r).toMatchObject({
      name: "Growlight X",
      equipmentType: "Lamp",
      productId: "GL-1",
      priceEur: 49.9,
      status: "wishlist",
    });
  });

  it("US-EQU-08 equipment wishes never show up among the plant wishes (buffer and zone hints unchanged)", async () => {
    await eq.create(anna, wish("Timer Y", { equipmentType: "Timer" }));
    const plantsOpen = await plants.open(anna);
    expect(plantsOpen.map((w) => w.name)).not.toContain("Timer Y");
    expect(await plants.bought(anna)).toEqual([]);
    expect(await plants.discarded(anna)).toEqual([]);
    expect(await plants.buy(anna, (await eq.list(anna))[0]?.id ?? "")).toBe("not_found");
  });

  it("US-EQU-08 the name is unique among all wishes of the account, plant or equipment", async () => {
    await plants.create(anna, {
      name: "Aloe vera",
      nameKey: "aloe vera",
      german: null,
      targetZoneId: null,
      difficulty: null,
      reasoning: null,
      imageUrl: null,
      imageSource: null,
      license: null,
    });
    expect(await eq.create(anna, wish("Aloe vera"))).toBe("name_taken");
  });

  it("FR-WUN-06 US-EQU-08 a new open equipment wish may reuse the name of a discarded or a bought wish, plant or equipment", async () => {
    const d = await eq.create(anna, wish("Lampe Verworfen"));
    if (typeof d === "string") throw new Error(d);
    await eq.discard(anna, d.id);
    expect(await eq.create(anna, wish("lampe verworfen"))).toMatchObject({ status: "wishlist" });
    const b = await eq.create(anna, wish("Lampe Gekauft"));
    if (typeof b === "string") throw new Error(b);
    await eq.buy(anna, b.id, null);
    expect(await eq.create(anna, wish("Lampe Gekauft"))).toMatchObject({ status: "wishlist" });
    const p = await plants.create(anna, {
      name: "Pumpe Plant Verworfen",
      nameKey: "pumpe plant verworfen",
      german: null,
      targetZoneId: null,
      difficulty: null,
      reasoning: null,
      imageUrl: null,
      imageSource: null,
      license: null,
    });
    if (typeof p === "string") throw new Error(p);
    await plants.discard(anna, p.id);
    expect(await eq.create(anna, wish("Pumpe Plant Verworfen"))).toMatchObject({
      status: "wishlist",
    });
  });

  it("FR-WUN-06 US-EQU-08 an open equipment wish still blocks the name, also folded, and another account is not blocked", async () => {
    expect(await eq.create(anna, wish("Timer Offen"))).toMatchObject({ status: "wishlist" });
    expect(await eq.create(anna, wish("TIMER offen"))).toBe("name_taken");
    const foreign = await eq.create(ben, wish("Timer Offen"));
    expect(foreign).toMatchObject({ name: "Timer Offen" });
    // Remove the foreign row again: the P-04 test below expects ben's list to stay empty.
    const foreignId = typeof foreign === "string" ? "" : foreign.id;
    await admin.query("delete from wish where id = $1", [foreignId]);
  });

  it("US-EQU-08 Bought changes an open wish once, a second call changes nothing", async () => {
    const made = await eq.create(anna, wish("Pumpe Z", { equipmentType: "Pump" }));
    const id = typeof made === "string" ? "" : made.id;
    expect(await eq.buy(anna, id, null)).toMatchObject({
      changed: true,
      wish: { status: "bought" },
    });
    expect(await eq.buy(anna, id, null)).toMatchObject({ changed: false });
    expect(await eq.discard(anna, id)).toBe("not_open");
  });

  it("US-EQU-08 Bought with the keeper's date stores it as YYYY-MM-DD text, not as a Date", async () => {
    const made = await eq.create(anna, wish("Lampe Datum"));
    const id = typeof made === "string" ? "" : made.id;
    const bought = await eq.buy(anna, id, "2026-12-19");
    expect(bought).toMatchObject({ changed: true, wish: { boughtAt: "2026-12-19" } });
    expect((await eq.list(anna)).find((w) => w.id === id)?.boughtAt).toBe("2026-12-19");
  });

  it("US-EQU-08 Bought without a date keeps the date empty: nothing invented (P-08)", async () => {
    const made = await eq.create(anna, wish("Lampe ohne Datum"));
    const id = typeof made === "string" ? "" : made.id;
    expect(await eq.buy(anna, id, null)).toMatchObject({ changed: true, wish: { boughtAt: null } });
    expect((await eq.list(anna)).find((w) => w.id === id)?.boughtAt).toBeNull();
  });

  it("US-EQU-08 a repeated Bought never changes the stored date", async () => {
    const made = await eq.create(anna, wish("Timer Datum"));
    const id = typeof made === "string" ? "" : made.id;
    await eq.buy(anna, id, "2026-12-01");
    expect(await eq.buy(anna, id, "2026-12-20")).toMatchObject({
      changed: false,
      wish: { boughtAt: "2026-12-01" },
    });
    expect((await eq.list(anna)).find((w) => w.id === id)?.boughtAt).toBe("2026-12-01");
  });

  it("US-EQU-08 Discard never sets a purchase date, and a discarded wish has none", async () => {
    const made = await eq.create(anna, wish("Topf verworfen", { equipmentType: "Pot" }));
    const id = typeof made === "string" ? "" : made.id;
    expect(await eq.discard(anna, id)).toMatchObject({
      changed: true,
      wish: { status: "discarded", boughtAt: null },
    });
    expect(await eq.buy(anna, id, "2026-12-20")).toBe("not_open");
    expect((await eq.list(anna)).find((w) => w.id === id)?.boughtAt).toBeNull();
  });

  it("US-EQU-08 a plant wish that is bought gets no purchase date (plant queries untouched)", async () => {
    const made = await plants.create(anna, {
      name: "Zamioculcas",
      nameKey: "zamioculcas",
      german: null,
      targetZoneId: null,
      difficulty: null,
      reasoning: null,
      imageUrl: null,
      imageSource: null,
      license: null,
    });
    const id = typeof made === "string" ? "" : made.id;
    await plants.buy(anna, id);
    const stored = await withAccount(pool, anna, (c) =>
      c.query<{ boughtAt: string | null }>(
        `select to_char(bought_at, 'YYYY-MM-DD') as "boughtAt" from wish where id = $1`,
        [id],
      ),
    );
    expect(stored.rows[0]?.boughtAt).toBeNull();
  });

  it("US-EQU-08 the migration 0027 adds bought_at as a nullable date column", async () => {
    const r = await admin.query<{ data_type: string; is_nullable: string }>(
      `select data_type, is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'wish' and column_name = 'bought_at'`,
    );
    expect(r.rows).toEqual([{ data_type: "date", is_nullable: "YES" }]);
  });

  it("US-EQU-08 P-04: another account sees and changes nothing", async () => {
    const made = await eq.create(anna, wish("Privat"));
    const id = typeof made === "string" ? "" : made.id;
    expect((await eq.list(ben)).map((w) => w.name)).toEqual([]);
    expect(await eq.buy(ben, id, null)).toBe("not_found");
    expect(await eq.discard(ben, id)).toBe("not_found");
    expect((await eq.list(anna)).find((w) => w.id === id)?.status).toBe("wishlist");
  });

  it("US-EQU-08 P-04: a foreign Bought with a date changes no date and shows none", async () => {
    const made = await eq.create(anna, wish("Privates Datum"));
    const id = typeof made === "string" ? "" : made.id;
    expect(await eq.buy(ben, id, "2026-12-20")).toBe("not_found");
    expect((await eq.list(ben)).some((w) => w.id === id)).toBe(false);
    expect(await eq.buy(anna, id, null)).toMatchObject({ changed: true });
    expect((await eq.list(anna)).find((w) => w.id === id)?.boughtAt).toBeNull();
  });

  it("US-EQU-08 the database refuses an equipment wish without type and a plant wish with equipment data", async () => {
    await expect(
      withAccount(pool, anna, (c) =>
        c.query("insert into wish (account_id, name, type) values ($1, 'Ohne Art', 'equipment')", [
          anna,
        ]),
      ),
    ).rejects.toMatchObject({ constraint: "wish_equipment_fields" });
    await expect(
      withAccount(pool, anna, (c) =>
        c.query("insert into wish (account_id, name, price_eur) values ($1, 'Pflanze', 3)", [anna]),
      ),
    ).rejects.toMatchObject({ constraint: "wish_equipment_fields" });
  });
});
