import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountWithName } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../../kernel/index.ts";
import { ComponentStockPostgres } from "../index.ts";

// US-SUB-01, DM-SUB-01, DM-SUB-02, P-04, P-08: components and my stock per account (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
let stock: ComponentStockPostgres;
const [anna, ben] = [randomUUID(), randomUUID()];
const EP623 = "https://ask.ifas.ufl.edu/publication/EP623/pdf";
const READ = "2027-01-02";
const NAMES = [
  "Aktivkohle",
  "Akadama",
  "Bims",
  "Erde",
  "Kokos-Chips",
  "Kokosfaser",
  "Lavagestein",
  "Perlite",
  "Pinienrinde",
  "Seramis",
  "Sphagnum",
  "Wurmhumus",
  "Zeolith",
];
const details = {
  ownName: "Bims fein",
  manufacturer: "Acme",
  model: "3 bis 6 mm",
  productId: "4001234567890",
  priceEur: 12.5,
  boughtAt: "2026-05-04",
  note: "Sack im Keller",
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  stock = new ComponentStockPostgres(pool);
  for (const id of [anna, ben]) await createAccountWithName(pool, id, `Sub-${id.slice(0, 8)}`);
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

const catalog = async (user: string, name: string) => {
  const found = (await stock.components(user)).find((c) => c.name === name);
  if (!found) throw new Error(`no component ${name}`);
  return found;
};
const added = async (user: string, name: string) => {
  const r = await stock.add(user, (await catalog(user, name)).id, "2027-01-01");
  if (typeof r === "string") throw new Error(r);
  return r;
};
const refill = (user: string, name: string, componentId: string | null = null) =>
  stock.refill(user, { componentId, name, productId: null, on: "2027-01-05" });

describe("US-SUB-01 the component catalog in the database", () => {
  it("US-SUB-01 FR-SUB-01 holds the starting components", async () => {
    const shared = (await stock.components(anna)).filter((c) => !c.own);
    expect(shared.map((c) => c.name).sort()).toEqual([...NAMES].sort());
    expect((await catalog(anna, "Bims")).otherNames).toContain("Pumice");
  });

  it("US-SUB-01 P-08 each value names its page and date; an unstated one is unknown", async () => {
    expect(await catalog(anna, "Perlite")).toMatchObject({
      drainage: { value: "high", sourceUrl: EP623, sourceDate: READ },
      waterHolding: null,
      ph: null,
    });
    expect((await catalog(anna, "Kokosfaser")).ph).toEqual({
      value: { min: 5.5, max: 6.8 },
      sourceUrl: EP623,
      sourceDate: READ,
    });
    for (const name of ["Erde", "Wurmhumus", "Aktivkohle", "Pinienrinde"])
      expect(await catalog(anna, name)).toMatchObject({
        drainage: null,
        waterHolding: null,
        ph: null,
        breakdown: null,
      });
  });
});

describe("US-SUB-01 my stock in the database", () => {
  it("US-SUB-01 adds a component once, as available, and refuses an unknown one", async () => {
    const pumice = await catalog(anna, "Bims");
    expect(await stock.add(anna, pumice.id, "2027-01-01")).toMatchObject({
      componentId: pumice.id,
      name: "Bims",
      componentName: "Bims",
      ownName: null,
      supply: "available",
      changedOn: "2027-01-01",
      priceEur: null,
      boughtAt: null,
    });
    expect(await stock.add(anna, pumice.id, "2027-01-02")).toBe("already_in_stock");
    expect(await stock.add(anna, randomUUID(), "2027-01-02")).toBe("component_unknown");
  });

  it("US-SUB-01 DM-SUB-02 changes the supply with its date and tells what it was before", async () => {
    const e = await added(anna, "Zeolith");
    expect(await stock.setSupply(anna, e.id, "low", "2027-01-03")).toMatchObject({
      entry: { supply: "low", changedOn: "2027-01-03" },
      previous: { supply: "available", changedOn: "2027-01-01" },
    });
    expect(await stock.setSupply(anna, e.id, "low", "2027-01-09")).toMatchObject({
      entry: { supply: "low", changedOn: "2027-01-03" },
      previous: { supply: "low" },
    });
    expect(await stock.setSupply(anna, randomUUID(), "low", "2027-01-09")).toBe("not_found");
  });

  it("US-SUB-01 keeps the details the keeper states and shows the own name", async () => {
    const e = (await stock.list(anna)).find((s) => s.componentName === "Bims");
    expect(await stock.update(anna, e?.id ?? "", details)).toMatchObject({
      ...details,
      name: "Bims fein",
      componentName: "Bims",
    });
    expect(await stock.update(anna, randomUUID(), details)).toBe("not_found");
  });

  it("US-SUB-01 refill finds the component by other name or own name and sets it to available", async () => {
    const e = (await stock.list(anna)).find((s) => s.componentName === "Bims");
    await stock.setSupply(anna, e?.id ?? "", "empty", "2027-01-04");
    expect(await refill(anna, " pumice ")).toMatchObject({
      id: e?.id,
      supply: "available",
      changedOn: "2027-01-05",
    });
    const again = await stock.refill(anna, {
      componentId: null,
      name: "BIMS FEIN",
      productId: null,
      on: "2027-02-01",
    });
    expect(again).toMatchObject({ id: e?.id, changedOn: "2027-01-05" });
  });

  it("US-SUB-01 refill without a matching name creates the keeper's own component, which removing deletes", async () => {
    const mine = await refill(anna, "Lehmkugeln Marke X");
    expect(mine).toMatchObject({
      name: "Lehmkugeln Marke X",
      supply: "available",
      boughtAt: "2027-01-05",
    });
    expect(await catalog(anna, "Lehmkugeln Marke X")).toMatchObject({ own: true, drainage: null });
    expect(await stock.remove(anna, mine.id)).toBe("removed");
    const names = (await stock.components(anna)).map((c) => c.name);
    expect(names).not.toContain("Lehmkugeln Marke X");
    expect(await stock.remove(anna, mine.id)).toBe("not_found");
  });

  it("US-SUB-01 removing a catalog component from the stock keeps it in the catalog", async () => {
    const e = await added(anna, "Sphagnum");
    expect(await stock.remove(anna, e.id)).toBe("removed");
    expect((await stock.list(anna)).map((s) => s.id)).not.toContain(e.id);
    expect((await catalog(anna, "Sphagnum")).own).toBe(false);
  });
});

describe("US-SUB-01 the stock of one account stays its own (P-04)", () => {
  it("P-04 another account sees and changes nothing of the stock or an own component", async () => {
    const own = await refill(anna, "Annas Mischung");
    expect(await stock.list(ben)).toEqual([]);
    expect((await stock.components(ben)).map((c) => c.name)).not.toContain("Annas Mischung");
    expect(await stock.add(ben, own.componentId, "2027-01-05")).toBe("component_unknown");
    expect(await stock.setSupply(ben, own.id, "empty", "2027-01-05")).toBe("not_found");
    expect(await stock.update(ben, own.id, details)).toBe("not_found");
    expect(await stock.remove(ben, own.id)).toBe("not_found");
    // A foreign component id does not reach it: the other keeper gets a component of their own.
    const other = await refill(ben, "Bens Mischung", own.componentId);
    expect(other.componentId).not.toBe(own.componentId);
    expect(other.name).toBe("Bens Mischung");
    expect((await stock.list(anna)).find((s) => s.id === own.id)).toMatchObject({
      supply: "available",
      note: null,
    });
  });

  it("P-04 the application role cannot write the shared catalog or use a foreign component", async () => {
    const asBen = (sql: string, values: unknown[] = []) =>
      withAccount(pool, ben, (c) => c.query(sql, values));
    await expect(
      asBen("insert into substrate_component (name) values ('Fremd')"),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(asBen("update substrate_component set name = name")).rejects.toMatchObject({
      code: "42501",
    });
    const deleted = await asBen("delete from substrate_component where owner_account_id is null");
    expect(deleted.rowCount).toBe(0);
    const foreign = (await stock.list(anna)).find((s) => s.name === "Annas Mischung");
    await expect(
      asBen(
        "insert into component_stock (account_id, component_id, changed_on) values ($1, $2, '2027-01-05')",
        [ben, foreign?.componentId],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });
});
