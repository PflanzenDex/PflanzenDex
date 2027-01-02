import { randomUUID } from "node:crypto";
import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ComponentStockPostgres } from "./equipment/index.ts";
import { createAccountWithTimeZone } from "./fixtures.ts";
import {
  createFileDatabase,
  migrate,
  MIGRATIONS_DIRECTORY,
  openPool,
  withAccount,
} from "./kernel/index.ts";

// US-SUB-01, US-DEV-07, P-10: migrations 0063 and 0064 on a database that holds substrate entries of the previous
// version, and what that version still writes afterwards (rollout, rollback). A database of its own (real PostgreSQL,
// `make db-up`).
const MIGRATION = "0063_equipment_substrate_stock.sql";
const WISH_MIGRATION = "0064_wishlist_substrate_component.sql";
const ZONE = "Pacific/Auckland";
const [anna, ben] = [randomUUID(), randomUUID()];

let created: Awaited<ReturnType<typeof createFileDatabase>>;
let owner: Pool;
let admin: Pool;
let stock: ComponentStockPostgres;
let applied: string[] = [];
let before: unknown[] = [];
const ids: Record<string, string> = {};
const madeDirs: string[] = [];

interface Old {
  readonly type?: string;
  readonly name: string;
  readonly status?: string;
  readonly supply?: string;
  readonly manufacturer?: string;
  readonly model?: string;
  readonly productId?: string;
  readonly priceEur?: number;
  readonly boughtAt?: string;
  readonly note?: string;
  readonly shareNote?: string;
  readonly createdAt?: string;
}

/** Writes an entry the way the previous app version does: as the application role of the account. */
const old = async (account: string, e: Old): Promise<string> => {
  const r = await withAccount(owner, account, (c) =>
    c.query<{ id: string }>(
      `insert into equipment (account_id, type, name, status, supply, manufacturer, model, product_id, price_eur,
         bought_at, note, shared, share_note, created_at)
       values (current_account(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text is not null, $11,
         coalesce($12::timestamptz, now())) returning id`,
      [
        e.type ?? "Substrate",
        e.name,
        e.status ?? null,
        e.supply ?? null,
        e.manufacturer ?? null,
        e.model ?? null,
        e.productId ?? null,
        e.priceEur ?? null,
        e.boughtAt ?? null,
        e.note ?? null,
        e.shareNote ?? null,
        e.createdAt ?? null,
      ],
    ),
  );
  return (r.rows[0] as { id: string }).id;
};
const change = (account: string, sql: string, values: unknown[]) =>
  withAccount(owner, account, (c) => c.query(sql, values));
const equipmentRows = async () =>
  (await admin.query("select * from equipment order by id")).rows as unknown[];
const stockOf = async (account: string) =>
  (
    await admin.query(
      `select c.name as component, c.owner_account_id is not null as own, s.own_name as "ownName", s.supply,
         to_char(s.changed_on, 'YYYY-MM-DD') as "changedOn", s.manufacturer, s.model, s.product_id as "productId",
         s.price_eur::float8 as "priceEur", to_char(s.bought_at, 'YYYY-MM-DD') as "boughtAt", s.note, s.shared,
         s.share_note as "shareNote", s.origin_equipment_id as origin
       from component_stock s join substrate_component c on c.id = s.component_id
      where s.account_id = $1 order by lower(coalesce(s.own_name, c.name)), lower(c.name)`,
      [account],
    )
  ).rows as Record<string, unknown>[];
const entryOf = async (account: string, origin: string) =>
  (await stockOf(account)).find((s) => s["origin"] === origin);
const unknown = {
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  shared: false,
  shareNote: null,
};

beforeAll(async () => {
  created = await createFileDatabase("sub1350mig");
  owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  admin = openPool(created.fixtureUrl, true);
  admin.on("error", () => undefined);
  const dir = mkdtempSync(join(tmpdir(), "sub1350mig-"));
  madeDirs.push(dir);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((n) => n < MIGRATION))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(dir, f));
  await migrate(owner, { directory: dir });

  await createAccountWithTimeZone(owner, anna, ZONE);
  await createAccountWithTimeZone(owner, ben, null);
  // 13:00 UTC on 1 March is already 2 March in Auckland.
  ids["full"] = await old(anna, {
    name: "Perlit",
    supply: "low",
    manufacturer: "Knauf",
    model: "P 3",
    productId: "4001234567890",
    priceEur: 7.9,
    boughtAt: "2026-03-01",
    note: "Sack im Keller",
    shareNote: "gute Körnung",
    createdAt: "2026-03-01T13:00:00Z",
  });
  ids["newer"] = await old(anna, {
    name: "Blähperlit",
    supply: "empty",
    boughtAt: "2026-06-01",
    createdAt: "2026-06-01T01:00:00Z",
  });
  ids["mix"] = await old(anna, {
    name: "Tante Ernas Mischung",
    createdAt: "2026-07-01T00:00:00Z",
  });
  await old(anna, { type: "Lamp", name: "Lampe", status: "active" });
  await old(anna, { type: "Fertilizer", name: "Dünger", supply: "available" });
  ids["ben"] = await old(ben, {
    name: "bims",
    supply: "available",
    createdAt: "2026-03-01T23:30:00Z",
  });
  await change(
    anna,
    `insert into wish (account_id, name, name_key, type, equipment_type)
     values (current_account(), 'Akadama', 'akadama', 'equipment', 'Substrate')`,
    [],
  );
  before = await equipmentRows();

  applied = await migrate(owner);
  stock = new ComponentStockPostgres(owner);
}, 120_000);

afterAll(async () => {
  await Promise.all([owner?.end(), admin?.end()]);
  await created?.drop();
  for (const d of madeDirs) rmSync(d, { recursive: true, force: true });
});

describe("US-SUB-01 migration 0063 converts the substrate entries (P-10)", () => {
  it("US-SUB-01 is applied by the owner role, once; a second run applies nothing", async () => {
    const own = applied.filter((name) => name === MIGRATION || name === WISH_MIGRATION);
    expect(own).toEqual([MIGRATION, WISH_MIGRATION]);
    expect(await migrate(owner)).toEqual([]);
  });

  it("US-SUB-01 P-10 the old rows stay exactly as they were", async () => {
    expect(await equipmentRows()).toEqual(before);
  });

  it("US-SUB-01 every field of an entry arrives; of several matches the newest takes the catalog component", async () => {
    expect(await stockOf(anna)).toEqual([
      {
        ...unknown,
        component: "Perlite",
        own: false,
        ownName: "Blähperlit",
        supply: "empty",
        changedOn: "2026-06-01",
        boughtAt: "2026-06-01",
        origin: ids["newer"],
      },
      {
        component: "Perlit",
        own: true,
        ownName: null,
        supply: "low",
        changedOn: "2026-03-02",
        manufacturer: "Knauf",
        model: "P 3",
        productId: "4001234567890",
        priceEur: 7.9,
        boughtAt: "2026-03-01",
        note: "Sack im Keller",
        shared: true,
        shareNote: "gute Körnung",
        origin: ids["full"],
      },
      {
        ...unknown,
        component: "Tante Ernas Mischung",
        own: true,
        ownName: null,
        supply: "available",
        changedOn: "2026-07-01",
        origin: ids["mix"],
      },
    ]);
  });

  it("US-SUB-01 P-04 another account gets only its own, dated in UTC without a known time zone (NFR-08)", async () => {
    expect(await stockOf(ben)).toEqual([
      {
        ...unknown,
        component: "Bims",
        own: false,
        ownName: "bims",
        supply: "available",
        changedOn: "2026-03-01",
        origin: ids["ben"],
      },
    ]);
  });

  it("US-SUB-01 an old substrate wish stays as it was, without a link", async () => {
    const r = await admin.query(
      "select name, status, substrate_component_id from wish where account_id = $1",
      [anna],
    );
    expect(r.rows).toEqual([{ name: "Akadama", status: "wishlist", substrate_component_id: null }]);
  });
});

describe("US-SUB-01 what the previous app version writes after the migration (US-DEV-07)", () => {
  it("US-SUB-01 a new entry is converted", async () => {
    ids["late"] = await old(anna, { name: "Lava", supply: "available" });
    expect(await entryOf(anna, ids["late"])).toMatchObject({
      component: "Lavagestein",
      ownName: "Lava",
      supply: "available",
    });
  });

  it("US-SUB-01 P-10 a change reaches the stock and leaves what the new version changed", async () => {
    const mine = (await stock.list(anna)).find((s) => s.name === "Perlit");
    await stock.update(anna, mine?.id ?? "", {
      ownName: null,
      manufacturer: "Knauf",
      model: "P 3",
      productId: "4001234567890",
      priceEur: 7.9,
      boughtAt: "2026-03-01",
      note: "neu im Vorrat",
    });
    await change(
      anna,
      "update equipment set supply = 'empty', name = 'Perlit grob' where id = $1",
      [ids["full"]],
    );
    const today = await admin.query<{ day: string }>(
      `select to_char((now() at time zone $1)::date, 'YYYY-MM-DD') as day`,
      [ZONE],
    );
    expect(await entryOf(anna, ids["full"] ?? "")).toMatchObject({
      component: "Perlit",
      ownName: "Perlit grob",
      supply: "empty",
      changedOn: today.rows[0]?.day,
      note: "neu im Vorrat",
    });
  });

  it("US-SUB-01 an entry under the name of a component that is in stock already does not fail", async () => {
    await stock.refill(anna, { componentId: null, name: "Lehm", productId: null, on: null });
    ids["lehm"] = await old(anna, { name: "Lehm", supply: "low" });
    expect(await entryOf(anna, ids["lehm"])).toMatchObject({
      component: "Lehm (2)",
      own: true,
      ownName: "Lehm",
      supply: "low",
    });
  });

  it("US-SUB-01 P-10 deleting an old entry leaves the stock in place", async () => {
    await change(anna, "delete from equipment where id = $1", [ids["mix"]]);
    const kept = (await stockOf(anna)).find((s) => s["component"] === "Tante Ernas Mischung");
    expect(kept).toMatchObject({ supply: "available", origin: null });
  });

  it("US-SUB-01 removing a stock entry removes its old entry too, so nothing stays behind", async () => {
    const lava = (await stock.list(anna)).find((s) => s.name === "Lava");
    expect(await stock.remove(anna, lava?.id ?? "")).toBe("removed");
    const left = await admin.query("select 1 from equipment where id = $1", [ids["late"]]);
    expect(left.rowCount).toBe(0);
    expect(await entryOf(anna, ids["late"] ?? "")).toBeUndefined();
  });
});
