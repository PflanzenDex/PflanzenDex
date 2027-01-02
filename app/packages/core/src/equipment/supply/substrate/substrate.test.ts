import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import {
  componentStockAdd,
  componentStockRemove,
  componentStockSetSupply,
  componentStockUpdate,
  substrateStock,
} from "./index";
import { InMemoryComponentStock } from "./test-helpers";

// US-SUB-01: the component catalog and my stock.
const anna = { userId: "anna" };
const ben = { userId: "ben" };
const timeZone = "Europe/Berlin";
let componentStock: InMemoryComponentStock;
let idem: InMemoryIdempotencyStore;
let now = new Date("2026-10-15T08:00:00Z");
let n = 0;

const deps = () => ({ componentStock, now: () => now });
const run = <E, A>(
  op: Parameters<typeof execute<E, A>>[0],
  input: unknown,
  context: { userId: string | null } = anna,
  idempotencyKey = `k${++n}`,
) => execute(op, { idempotency: idem }, { context, input, idempotencyKey });
const add = (componentId: string, context = anna, extra: Record<string, unknown> = {}) =>
  run(componentStockAdd(deps()), { componentId, timeZone, ...extra }, context);
const set = (id: string, supply: string, context = anna) =>
  run(componentStockSetSupply(deps()), { id, supply, timeZone }, context);
const update = (input: unknown, context = anna) =>
  run(componentStockUpdate(deps()), input, context);
const remove = (id: string, context = anna) => run(componentStockRemove(deps()), { id }, context);
const errorOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);
const stockId = (r: Awaited<ReturnType<typeof add>>) => (r.ok ? r.value.id : "");

let perlite: string;
beforeEach(() => {
  componentStock = new InMemoryComponentStock();
  idem = new InMemoryIdempotencyStore();
  now = new Date("2026-10-15T08:00:00Z");
  perlite = componentStock.component("Perlite");
});

describe("US-SUB-01 take a component into my stock", () => {
  it("US-SUB-01 it starts as available with the keeper's local date", async () => {
    // 23:30 UTC is already the next day in Berlin (NFR-08).
    now = new Date("2026-10-15T23:30:00Z");
    expect(await add(perlite)).toMatchObject({
      ok: true,
      value: { name: "Perlite", supply: "available", changedOn: "2026-10-16" },
    });
  });

  it("US-SUB-01 a second time is refused and nothing is written", async () => {
    await add(perlite);
    const writes = componentStock.writes;
    expect(errorOf(await add(perlite))).toBe("component_stock.already_in_stock");
    expect(componentStock.writes).toBe(writes);
  });

  it("US-SUB-01 an unknown component and another keeper's own one are refused", async () => {
    const own = componentStock.component("Bens Mischung", "ben");
    expect(errorOf(await add(own))).toBe("substrate_component.not_found");
    expect(errorOf(await add("00000000-0000-4000-8000-000000009999"))).toBe(
      "substrate_component.not_found",
    );
    expect(componentStock.entries).toHaveLength(0);
  });

  it("US-SUB-01 the same Idempotency-Key writes once", async () => {
    const op = componentStockAdd(deps());
    const input = { componentId: perlite, timeZone };
    await run(op, input, anna, "same");
    await run(op, input, anna, "same");
    expect(componentStock.entries).toHaveLength(1);
  });

  it("US-SUB-01 a date in the future is refused", async () => {
    expect(errorOf(await add(perlite, anna, { date: "2026-10-16" }))).toBe("input.invalid");
  });
});

describe("US-SUB-01 set how much is left", () => {
  it("US-SUB-01 the answer names the level and date from before, for undo", async () => {
    const id = stockId(await add(perlite));
    now = new Date("2026-10-20T08:00:00Z");
    expect(await set(id, "low")).toMatchObject({
      ok: true,
      value: {
        entry: { supply: "low", changedOn: "2026-10-20" },
        previous: { supply: "available", changedOn: "2026-10-15" },
      },
    });
  });

  it("US-SUB-01 the same level again keeps its date", async () => {
    const id = stockId(await add(perlite));
    now = new Date("2026-10-20T08:00:00Z");
    expect(await set(id, "available")).toMatchObject({
      ok: true,
      value: { entry: { changedOn: "2026-10-15" } },
    });
  });

  it("US-SUB-01 an unknown level, an unknown entry and another keeper's entry are refused", async () => {
    const id = stockId(await add(perlite));
    expect(errorOf(await set(id, "gone"))).toBe("input.invalid");
    expect(errorOf(await set(id, "empty", ben))).toBe("component_stock.not_found");
    expect(componentStock.entries[0]?.supply).toBe("available");
  });
});

describe("US-SUB-01 details of a stock entry", () => {
  const details = {
    ownName: "Bims aus dem Garten",
    manufacturer: "Muster",
    model: null,
    productId: "4001234567890",
    priceEur: 8.9,
    boughtAt: "2026-09-01",
    note: "3 bis 6 mm",
  };

  it("US-SUB-01 details are stored; a field left out becomes unknown again (P-08)", async () => {
    const id = stockId(await add(perlite));
    expect(await update({ id, ...details })).toMatchObject({
      ok: true,
      value: { name: "Bims aus dem Garten", componentName: "Perlite", priceEur: 8.9 },
    });
    expect(await update({ id })).toMatchObject({
      ok: true,
      value: { name: "Perlite", ownName: null, priceEur: null, note: null },
    });
  });

  it("US-SUB-01 a web address as product id is refused", async () => {
    const id = stockId(await add(perlite));
    expect(errorOf(await update({ id, productId: "https://shop.example/x" }))).toBe(
      "input.invalid",
    );
  });

  it("US-SUB-01 another keeper cannot change or remove the entry", async () => {
    const id = stockId(await add(perlite));
    expect(errorOf(await update({ id, ...details }, ben))).toBe("component_stock.not_found");
    expect(errorOf(await remove(id, ben))).toBe("component_stock.not_found");
    expect(componentStock.entries[0]?.ownName).toBeNull();
  });
});

describe("US-SUB-01 remove a component from my stock", () => {
  it("US-SUB-01 the entry is gone, the catalog component stays", async () => {
    const id = stockId(await add(perlite));
    expect(await remove(id)).toMatchObject({ ok: true, value: { id } });
    const view = await substrateStock(deps(), "anna");
    expect(view.stock).toEqual([]);
    expect(view.components.map((c) => c.name)).toEqual(["Perlite"]);
  });

  it("US-SUB-01 the view lists the catalog, the own components and the own stock only", async () => {
    componentStock.component("Annas Mischung", "anna");
    componentStock.component("Bens Mischung", "ben");
    await add(perlite, ben);
    const view = await substrateStock(deps(), "anna");
    expect(view.components.map((c) => c.name)).toEqual(["Perlite", "Annas Mischung"]);
    expect(view.stock).toEqual([]);
  });
});
