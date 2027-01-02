import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryComponentStock } from "../supply/substrate/test-helpers";
import {
  equipmentPrefillOf,
  equipmentWishBuy,
  equipmentWishCreate,
  equipmentWishDiscard,
  equipmentWishes,
} from "./index";
import { InMemoryEquipmentWishes } from "./test-helpers";

// US-EQU-08: wishes of type equipment; "Bought" hands name, product id, type and price to the equipment form.
const anna = { userId: "anna" };
const ben = { userId: "ben" };
let wishes: InMemoryEquipmentWishes;
let idem: InMemoryIdempotencyStore;
let n = 0;

const run = <E, A>(
  op: Parameters<typeof execute<E, A>>[0],
  input: unknown,
  context: { userId: string | null } = anna,
) => execute(op, { idempotency: idem }, { context, input, idempotencyKey: `k${++n}` });
const create = (input: unknown, context = anna) =>
  run(equipmentWishCreate({ wishes }), input, context);
const buy = (wishId: unknown, context = anna, extra: Record<string, unknown> = {}) =>
  run(
    equipmentWishBuy({ wishes, componentStock: new InMemoryComponentStock() }),
    { wishId, ...extra },
    context,
  );
const errorOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);

beforeEach(() => {
  wishes = new InMemoryEquipmentWishes();
  idem = new InMemoryIdempotencyStore();
});

describe("US-EQU-08 record an equipment wish", () => {
  it("US-EQU-08 type and name are enough; product id and price stay unknown (P-08)", async () => {
    const r = await create({ equipmentType: "Lamp", name: "Growlight X" });
    expect(r).toMatchObject({
      ok: true,
      value: { status: "wishlist", productId: null, priceEur: null, equipmentType: "Lamp" },
    });
  });

  it("US-EQU-08 a missing type or name is refused and nothing is written", async () => {
    expect(errorOf(await create({ name: "x" }))).toBe("input.invalid");
    expect(errorOf(await create({ equipmentType: "Lamp" }))).toBe("input.invalid");
    expect(errorOf(await create({ equipmentType: "Gizmo", name: "x" }))).toBe("input.invalid");
    expect(wishes.writes).toBe(0);
  });

  it("US-EQU-08 a product id that is a URL and a price with fractions of a cent are refused", async () => {
    expect(
      errorOf(
        await create({ equipmentType: "Lamp", name: "A", productId: "https://shop.example/x" }),
      ),
    ).toBe("input.invalid");
    expect(errorOf(await create({ equipmentType: "Lamp", name: "A", priceEur: 1.234 }))).toBe(
      "input.invalid",
    );
  });

  it("US-EQU-08 the name is unique among the wishes of the account, folded (FR-WUN-06)", async () => {
    await create({ equipmentType: "Lamp", name: "Growlight X" });
    expect(errorOf(await create({ equipmentType: "Pot", name: "growlight  x" }))).toBe(
      "wish.name_taken",
    );
    expect((await create({ equipmentType: "Lamp", name: "Growlight X" }, ben)).ok).toBe(true);
  });
});

describe("FR-WUN-06 US-EQU-08 only open equipment wishes hold a name", () => {
  it("FR-WUN-06 US-EQU-08 a name of a discarded or a bought equipment wish is free for a new open wish", async () => {
    const d = await create({ equipmentType: "Lamp", name: "Growlight Alt" });
    if (!d.ok) throw new Error(d.error.code);
    await run(equipmentWishDiscard({ wishes }), { wishId: d.value.id });
    expect(await create({ equipmentType: "Lamp", name: "growlight alt" })).toMatchObject({
      ok: true,
      value: { status: "wishlist" },
    });
    const b = await create({ equipmentType: "Pot", name: "Topf Gekauft" });
    if (!b.ok) throw new Error(b.error.code);
    await buy(b.value.id);
    expect(await create({ equipmentType: "Pot", name: "Topf Gekauft" })).toMatchObject({
      ok: true,
      value: { status: "wishlist" },
    });
  });

  it("FR-WUN-06 US-EQU-08 an open equipment wish still refuses the name, folded; another account is not blocked", async () => {
    await create({ equipmentType: "Lamp", name: "Growlight Offen" });
    expect(errorOf(await create({ equipmentType: "Pot", name: "GROWLIGHT offen" }))).toBe(
      "wish.name_taken",
    );
    expect(await create({ equipmentType: "Pot", name: "Growlight Offen" }, ben)).toMatchObject({
      ok: true,
    });
  });
});

describe("US-EQU-08 Bought", () => {
  it("US-EQU-08 'Bought' sets the status and returns name, product id, type and price as prefill", async () => {
    const made = await create({
      equipmentType: "Timer",
      name: "Zeitschaltuhr",
      productId: "ZS-100",
      priceEur: 12.5,
    });
    const id = made.ok ? made.value.id : "";
    const r = await buy(id);
    expect(r).toMatchObject({
      ok: true,
      value: {
        changed: true,
        wish: { status: "bought" },
        prefill: { type: "Timer", name: "Zeitschaltuhr", productId: "ZS-100", priceEur: 12.5 },
      },
    });
  });

  it("US-EQU-08 the prefill of a wish row is name, product id, type and price, and nothing the wish does not know", () => {
    expect(
      equipmentPrefillOf({
        equipmentType: "Lamp",
        name: "Growlight X",
        productId: null,
        priceEur: 49.9,
      }),
    ).toEqual({ type: "Lamp", name: "Growlight X", productId: null, priceEur: 49.9 });
  });

  it("US-EQU-08 without a price the prefill has none: nothing is invented (P-08)", async () => {
    const made = await create({ equipmentType: "Pot", name: "Topf" });
    const r = await buy(made.ok ? made.value.id : "");
    expect(r).toMatchObject({ ok: true, value: { prefill: { productId: null, priceEur: null } } });
  });

  it("US-EQU-08 a second 'Bought' changes nothing; a discarded wish stays discarded", async () => {
    const a = await create({ equipmentType: "Pot", name: "Topf" });
    const b = await create({ equipmentType: "Pot", name: "Topf 2" });
    const idA = a.ok ? a.value.id : "";
    const idB = b.ok ? b.value.id : "";
    await buy(idA);
    const writes = wishes.writes;
    expect(await buy(idA)).toMatchObject({ ok: true, value: { changed: false } });
    expect(wishes.writes).toBe(writes);
    await run(equipmentWishDiscard({ wishes }), { wishId: idB });
    expect(errorOf(await buy(idB))).toBe("wish.not_open");
  });

  it("US-EQU-08 a foreign wish looks like an unknown one (P-04)", async () => {
    const made = await create({ equipmentType: "Pot", name: "Topf" });
    expect(errorOf(await buy(made.ok ? made.value.id : "", ben))).toBe("wish.not_found");
  });

  it("US-EQU-08 'Bought' with the keeper's date `on` stores it on the wish", async () => {
    const made = await create({ equipmentType: "Lamp", name: "Lampe am Tag" });
    const id = made.ok ? made.value.id : "";
    const r = await buy(id, anna, { on: "2026-12-19" });
    expect(r).toMatchObject({
      ok: true,
      value: { changed: true, wish: { status: "bought", boughtAt: "2026-12-19" } },
    });
  });

  it("US-EQU-08 'on' is optional: a Bought without it stores no date and invents none (P-08)", async () => {
    const made = await create({ equipmentType: "Lamp", name: "Lampe ohne Datum" });
    const r = await buy(made.ok ? made.value.id : "");
    expect(r).toMatchObject({ ok: true, value: { changed: true, wish: { boughtAt: null } } });
    const r2 = await buy(made.ok ? made.value.id : "", anna, { on: null });
    expect(r2).toMatchObject({ ok: true, value: { changed: false, wish: { boughtAt: null } } });
  });

  it("US-EQU-08 'on' that is not a calendar date from 1900 on is refused and nothing is written", async () => {
    const made = await create({ equipmentType: "Lamp", name: "Lampe falsches Datum" });
    const id = made.ok ? made.value.id : "";
    const writes = wishes.writes;
    for (const on of ["2026-02-30", "19.12.2026", "1899-12-31", "2026-12-19T10:00:00Z", 20261219])
      expect(errorOf(await buy(id, anna, { on }))).toBe("input.invalid");
    expect(wishes.writes).toBe(writes);
    expect((await equipmentWishes({ wishes }, "anna")).open.map((w) => w.name)).toEqual([
      "Lampe falsches Datum",
    ]);
  });

  it("US-EQU-08 a repeated Bought keeps the first date; the second `on` changes nothing", async () => {
    const made = await create({ equipmentType: "Pot", name: "Topf Datum" });
    const id = made.ok ? made.value.id : "";
    await buy(id, anna, { on: "2026-12-01" });
    const again = await buy(id, anna, { on: "2026-12-20" });
    expect(again).toMatchObject({
      ok: true,
      value: { changed: false, wish: { boughtAt: "2026-12-01" } },
    });
  });

  it("US-EQU-08 Discard never sets a purchase date and ignores `on`", async () => {
    const made = await create({ equipmentType: "Pot", name: "Topf verworfen" });
    const id = made.ok ? made.value.id : "";
    const discarded = await run(equipmentWishDiscard({ wishes }), { wishId: id });
    expect(discarded).toMatchObject({ ok: true, value: { wish: { boughtAt: null } } });
    expect(errorOf(await buy(id, anna, { on: "2026-12-20" }))).toBe("wish.not_open");
    expect((await equipmentWishes({ wishes }, "anna")).discarded[0]?.boughtAt).toBeNull();
  });

  it("US-EQU-08 the prefill of the equipment form carries no purchase date (P-08)", async () => {
    const made = await create({ equipmentType: "Timer", name: "Zeitschaltuhr Datum", priceEur: 3 });
    const r = await buy(made.ok ? made.value.id : "", anna, { on: "2026-12-19" });
    expect(r).toMatchObject({ ok: true, value: { prefill: { type: "Timer", priceEur: 3 } } });
    expect(Object.keys(r.ok ? r.value.prefill : {}).sort()).toEqual([
      "name",
      "priceEur",
      "productId",
      "type",
    ]);
  });
});

describe("US-EQU-08 lists", () => {
  it("US-EQU-08 equipment wishes are listed by status; bought and discarded ones stay readable (P-10)", async () => {
    const a = await create({ equipmentType: "Pot", name: "Topf" });
    await create({ equipmentType: "Lamp", name: "Lampe" });
    await buy(a.ok ? a.value.id : "");
    const list = await equipmentWishes({ wishes }, "anna");
    expect(list.open.map((w) => w.name)).toEqual(["Lampe"]);
    expect(list.bought.map((w) => w.name)).toEqual(["Topf"]);
    expect((await equipmentWishes({ wishes }, "ben")).open).toEqual([]);
  });
});
