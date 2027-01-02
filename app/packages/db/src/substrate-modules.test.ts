import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ComponentStockPostgres, EquipmentPostgres } from "./equipment/index.ts";
import { createAccountWithName } from "./fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "./kernel/index.ts";
import { AccountDataPostgres, AccountDeletionPostgres } from "./privacy/index.ts";
import { EquipmentWishesPostgres } from "./wishlist/index.ts";

// US-SUB-01, US-ACC-04, P-04, P-05: what the substrate stock does across modules: data export, account deletion and the
// component of an equipment wish (real PostgreSQL, `make db-up`). The tests of one module stay in its folder (AB-8, AB-9).
let pool: Pool;
let admin: Pool;
let stock: ComponentStockPostgres;
const [anna, ben, gone] = [randomUUID(), randomUUID(), randomUUID()];

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  stock = new ComponentStockPostgres(pool);
  for (const id of [anna, ben, gone])
    await createAccountWithName(pool, id, `Mod-${id.slice(0, 8)}`);
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben, gone]]);
  await admin.end();
  await pool.end();
});

const refill = (user: string, name: string) =>
  stock.refill(user, { componentId: null, name, productId: null, on: "2027-01-05" });
const catalogId = async (name: string) =>
  (
    await admin.query<{ id: string }>(
      "select id from substrate_component where owner_account_id is null and name = $1",
      [name],
    )
  ).rows[0]?.id ?? "";

describe("US-SUB-01 the substrate stock in the data export (US-ACC-04)", () => {
  it("US-SUB-01 carries the own stock and own components, not the catalog and nothing of another account", async () => {
    await refill(anna, "Annas Export-Mischung");
    await refill(anna, "Perlite");
    await refill(ben, "Bens Export-Mischung");
    const data = await new AccountDataPostgres(pool).read(anna);
    const own = data?.tables["substrate_component"] ?? [];
    expect(own.map((row) => row["name"])).toEqual(["Annas Export-Mischung"]);
    const rows = data?.tables["component_stock"] ?? [];
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row["account_id"] === anna)).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(/Bens Export-Mischung/);
    expect(JSON.stringify(data)).not.toContain(ben);
  });
});

describe("US-SUB-01 erasing an account (US-ACC-04)", () => {
  const rows = async () =>
    (
      await admin.query<{ stock: number; own: number }>(
        `select (select count(*)::int from component_stock where account_id = $1) as stock,
           (select count(*)::int from substrate_component where owner_account_id = $1) as own`,
        [gone],
      )
    ).rows[0];

  it("US-ACC-04 erasing an account removes its stock and own components and keeps the catalog", async () => {
    // An old entry of the previous app version, so that the stock has an origin as well.
    await new EquipmentPostgres(pool).create(
      gone,
      {
        type: "Substrate",
        name: "Alte Mischung",
        manufacturer: null,
        model: null,
        productId: null,
        priceEur: null,
        boughtAt: null,
        note: null,
        lightZoneId: null,
        diameterCm: null,
        heightCm: null,
        material: null,
        drainage: null,
      },
      null,
    );
    await refill(gone, "Perlite");
    expect(await rows()).toEqual({ stock: 2, own: 1 });
    const deletions = new AccountDeletionPostgres(pool);
    await deletions.request(gone, new Date(Date.now() + 86_400_000));
    await admin.query(
      `update account_deletion set requested_at = now() - interval '2 days',
         due_at = now() - interval '1 day' where account_id = $1`,
      [gone],
    );
    expect(await deletions.erase(gone, new Date())).toEqual({ subject: null });
    expect(await rows()).toEqual({ stock: 0, own: 0 });
    expect(await catalogId("Perlite")).not.toBe("");
  });
});

describe("US-SUB-01 the component of a substrate wish (US-EQU-08, P-04)", () => {
  it("US-SUB-01 P-04 a substrate wish keeps its component; a foreign or unknown one is refused", async () => {
    const wishes = new EquipmentWishesPostgres(pool);
    const substrate = (name: string, componentId: string) => ({
      name,
      nameKey: name.toLowerCase(),
      equipmentType: "Substrate" as const,
      productId: null,
      priceEur: null,
      componentId,
    });
    const own = await withAccount(pool, ben, (c) =>
      c.query<{ id: string }>(
        "insert into substrate_component (owner_account_id, name) values ($1, 'Bens Mix') returning id",
        [ben],
      ),
    );
    const bens = own.rows[0]?.id ?? "";
    const perlite = await catalogId("Perlite");
    expect(await wishes.create(anna, substrate("Perlite Nachkauf", perlite))).toMatchObject({
      componentId: perlite,
    });
    expect(await wishes.create(ben, substrate("Bens Mix", bens))).toMatchObject({
      componentId: bens,
    });
    expect(await wishes.create(anna, substrate("Fremder Mix", bens))).toBe("component_unknown");
    expect(await wishes.create(anna, substrate("Kein Mix", randomUUID()))).toBe(
      "component_unknown",
    );
    expect((await wishes.list(anna)).map((w) => w.name)).not.toContain("Fremder Mix");
  });
});
