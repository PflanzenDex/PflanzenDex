import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryComponentStock } from "../supply/substrate/test-helpers";
import { equipmentWishBuy, equipmentWishCreate } from "./index";
import { InMemoryEquipmentWishes } from "./test-helpers";

// US-SUB-01: a substrate wish names its component, and "Bought" fills the substrate stock instead of a device form.
const anna = { userId: "anna" };
let wishes: InMemoryEquipmentWishes;
let stock: InMemoryComponentStock;
let idem: InMemoryIdempotencyStore;
let n = 0;

const run = <E, A>(op: Parameters<typeof execute<E, A>>[0], input: unknown) =>
  execute(op, { idempotency: idem }, { context: anna, input, idempotencyKey: `s${++n}` });
const create = (extra: Record<string, unknown>) =>
  run(equipmentWishCreate({ wishes }), { equipmentType: "Substrate", ...extra });
async function wishFor(extra: Record<string, unknown>): Promise<string> {
  const r = await create(extra);
  if (!r.ok) throw new Error(r.error.code);
  return r.value.id;
}
const buy = (wishId: string, extra: Record<string, unknown> = {}) =>
  run(equipmentWishBuy({ wishes, componentStock: stock }), { wishId, ...extra });
const errorOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);

beforeEach(() => {
  wishes = new InMemoryEquipmentWishes();
  stock = new InMemoryComponentStock();
  idem = new InMemoryIdempotencyStore();
});

describe("US-SUB-01 a wish for a substrate component", () => {
  it("US-SUB-01 an empty component on the wishlist keeps its link to the component", async () => {
    const perlite = stock.component("Perlite");
    const r = await create({ name: "Perlite", componentId: perlite });
    expect(r).toMatchObject({ ok: true, value: { componentId: perlite, status: "wishlist" } });
  });

  it("US-SUB-01 only a substrate wish can name a component", async () => {
    const perlite = stock.component("Perlite");
    const r = await run(equipmentWishCreate({ wishes }), {
      equipmentType: "Pot",
      name: "Topf",
      componentId: perlite,
    });
    expect(errorOf(r)).toBe("input.invalid");
    expect(wishes.writes).toBe(0);
  });

  it("US-SUB-01 a component the account cannot see is refused and nothing is written (P-04)", async () => {
    const foreign = stock.component("Bens Mischung", "ben");
    wishes.unknownComponents.add(foreign);
    const r = await create({ name: "Bens Mischung", componentId: foreign });
    expect(errorOf(r)).toBe("substrate_component.not_found");
    expect(wishes.writes).toBe(0);
  });
});

describe("US-SUB-01 'Bought' on a substrate wish", () => {
  it("US-SUB-01 creates the stock of the linked component as available, with the purchase date", async () => {
    const perlite = stock.component("Perlite");
    const r = await buy(await wishFor({ name: "Perlit vom Markt", componentId: perlite }), {
      on: "2026-12-19",
    });
    expect(r).toMatchObject({
      ok: true,
      value: {
        changed: true,
        stock: { componentId: perlite, supply: "available", changedOn: "2026-12-19" },
        hint: { text: "„Perlite“ steht jetzt als „Vorhanden“ in deinem Substrat-Vorrat." },
      },
    });
  });

  it("US-SUB-01 sets an empty stock to available and keeps one entry per component", async () => {
    const perlite = stock.component("Perlite");
    await stock.add("anna", perlite, "2026-09-01");
    await stock.setSupply("anna", stock.entries[0]?.id ?? "", "empty", "2026-09-20");
    await buy(await wishFor({ name: "Perlite", componentId: perlite }), { on: "2026-12-19" });
    expect(stock.entries).toHaveLength(1);
    expect(stock.entries[0]).toMatchObject({ supply: "available", changedOn: "2026-12-19" });
  });

  it("US-SUB-01 an old wish without a link takes the component of that name", async () => {
    const bims = stock.component("Bims");
    const r = await buy(await wishFor({ name: " bims " }));
    expect(r).toMatchObject({ ok: true, value: { stock: { componentId: bims } } });
    expect(stock.catalog).toHaveLength(1);
  });

  it("US-SUB-01 an old wish without a match becomes the keeper's own component (P-10)", async () => {
    const r = await buy(await wishFor({ name: "Bonsai-Mischung" }));
    expect(r).toMatchObject({
      ok: true,
      value: { stock: { name: "Bonsai-Mischung", supply: "available" } },
    });
    expect(stock.catalog).toMatchObject([{ name: "Bonsai-Mischung", own: true, userId: "anna" }]);
  });

  it("US-SUB-01 a second 'Bought' writes nothing and says where the stock is", async () => {
    const id = await wishFor({ name: "Bims" });
    await buy(id);
    const writes = stock.writes;
    const again = await buy(id);
    expect(again).toMatchObject({
      ok: true,
      value: {
        changed: false,
        stock: null,
        hint: { nextAction: "Den Stand findest du in deinem Substrat-Vorrat." },
      },
    });
    expect(stock.writes).toBe(writes);
  });

  it("US-SUB-01 'Bought' on a device wish leaves the stock alone", async () => {
    const r = await run(equipmentWishCreate({ wishes }), { equipmentType: "Pot", name: "Topf" });
    const bought = await buy(r.ok ? r.value.id : "");
    expect(bought).toMatchObject({ ok: true, value: { stock: null } });
    expect(stock.writes).toBe(0);
  });
});
