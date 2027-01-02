import { describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { equipmentSetSupply } from "../../supply";
import { equipmentSetStatus } from "../../record";
import { equipmentRecord } from "../../record";
import { InMemoryEquipment } from "../../store/test-helpers";
import { InMemoryComponentStock } from "../../supply/substrate/test-helpers";
import { equipmentNeedView, equipmentNeeds } from "./index";

const Z2 = "00000000-0000-4000-8000-0000000000a2";
const Z3 = "00000000-0000-4000-8000-0000000000a3";
const anna = { userId: "anna" };

function setUp(
  opts: {
    stock?: Record<string, number>;
    wishZones?: (string | null)[];
    /** The zones the keeper marked as daylight (US-LIC-06). */
    daylight?: string[];
    /** The keeper deleted every light zone. */
    noZones?: boolean;
  } = {},
) {
  const equipment = new InMemoryEquipment({ anna: [Z2, Z3] });
  const componentStock = new InMemoryComponentStock();
  const idem = new InMemoryIdempotencyStore();
  let n = 0;
  const run = <E, A>(op: Parameters<typeof execute<E, A>>[0], input: unknown) =>
    execute(op, { idempotency: idem }, { context: anna, input, idempotencyKey: `k${++n}` });
  const add = async (type: string, name: string, extra: Record<string, unknown> = {}) => {
    const r = await run(equipmentRecord({ equipment }), { type, name, ...extra });
    return r.ok ? r.value.id : "";
  };
  const deps = {
    equipment,
    zones: {
      list: async (u: string) =>
        u === "anna" && !opts.noZones
          ? [
              {
                id: Z2,
                name: "Lampe 2",
                luxCeiling: 15000,
                ppfd: 300,
                sortOrder: 2,
                daylight: opts.daylight?.includes(Z2) ?? false,
              },
              {
                id: Z3,
                name: "Lampe 3",
                luxCeiling: 8000,
                ppfd: 150,
                sortOrder: 3,
                daylight: opts.daylight?.includes(Z3) ?? false,
              },
            ]
          : [],
    },
    stock: {
      stock: async (u: string) =>
        u === "anna"
          ? Object.entries(opts.stock ?? {}).map(([zoneId, count]) => ({
              zoneId,
              name: zoneId,
              count,
            }))
          : [],
    },
    wishes: {
      open: async (u: string) =>
        u === "anna" ? (opts.wishZones ?? []).map((targetZoneId) => ({ targetZoneId })) : [],
    },
    componentStock,
  } as never;
  return {
    equipment,
    componentStock,
    run,
    add,
    needs: (u = "anna") => equipmentNeeds(deps, u),
    view: (u = "anna") => equipmentNeedView(deps, u),
  };
}

describe("US-EQU-07 what is missing, derived from own data", () => {
  it("US-EQU-07 nothing is missing for an account with enough lamps and supply", async () => {
    const s = setUp({ stock: { [Z2]: 2 } });
    await s.add("Lamp", "Lampe A", { lightZoneId: Z2 });
    await s.add("Plant agent", "Neemöl");
    expect(await s.needs()).toEqual([]);
  });

  it("US-EQU-07 a consumable that is low or empty is listed with reason, source and next action", async () => {
    const s = setUp();
    const soil = await s.add("Plant agent", "Neemöl");
    const feed = await s.add("Fertilizer", "Dünger");
    await s.run(equipmentSetSupply({ equipment: s.equipment }), { id: soil, supply: "low" });
    await s.run(equipmentSetSupply({ equipment: s.equipment }), { id: feed, supply: "empty" });
    const list = await s.needs();
    expect(list.map((n) => [n.id, n.kind])).toEqual([
      [`supply:${soil}`, "supply_low"],
      [`supply:${feed}`, "supply_low"],
    ]);
    expect(list[1]?.reason).toContain("ist leer");
    for (const n of list) {
      expect(n.source.length).toBeGreaterThan(0);
      expect(n.nextAction.length).toBeGreaterThan(0);
    }
  });

  it("US-QS-32 each need names where its step is done: a device record or the form of a new lamp for a zone (F-0153)", async () => {
    const s = setUp({ stock: { [Z2]: 4 }, wishZones: [Z3] });
    const soil = await s.add("Plant agent", "Neemöl");
    await s.run(equipmentSetSupply({ equipment: s.equipment }), { id: soil, supply: "low" });
    const timer = await s.add("Timer", "Timer A");
    await s.run(equipmentSetStatus({ equipment: s.equipment }), { id: timer, status: "defective" });
    const targets = new Map((await s.needs()).map((n) => [n.id, n.target]));
    expect(targets.get(`supply:${soil}`)).toEqual({ kind: "device", id: soil });
    expect(targets.get(`replace:${timer}`)).toEqual({ kind: "device", id: timer });
    expect(targets.get(`zone:${Z2}`)).toEqual({ kind: "zone", zoneId: Z2 });
    expect(targets.get(`zone:${Z3}`)).toEqual({ kind: "zone", zoneId: Z3 });
  });

  it("US-QS-32 F-0153 every need carries the step as its title and the cause as one short line, the source is not part of them", async () => {
    const s = setUp({ stock: { [Z2]: 14 }, wishZones: [Z2, Z2, Z3] });
    const soil = await s.add("Plant agent", "Aroid-Mix");
    await s.run(equipmentSetSupply({ equipment: s.equipment }), { id: soil, supply: "low" });
    const feed = await s.add("Fertilizer", "Dünger");
    await s.run(equipmentSetSupply({ equipment: s.equipment }), { id: feed, supply: "empty" });
    const lamp = await s.add("Lamp", "Stecklingslampe 15 W", { lightZoneId: Z3 });
    await s.run(equipmentSetStatus({ equipment: s.equipment }), { id: lamp, status: "defective" });
    const byId = new Map((await s.needs()).map((n) => [n.id, n]));
    expect(byId.get(`supply:${soil}`)).toMatchObject({
      title: "Aroid-Mix nachkaufen",
      cause: "wird knapp",
    });
    expect(byId.get(`supply:${feed}`)).toMatchObject({
      title: "Dünger nachkaufen",
      cause: "ist leer",
    });
    expect(byId.get(`zone:${Z2}`)).toMatchObject({
      title: "Lampe für Zone 2 erfassen",
      cause: "14 Pflanzen und 2 Wünsche ohne aktive Lampe",
    });
    expect(byId.get(`replace:${lamp}`)).toMatchObject({
      title: "Stecklingslampe 15 W ersetzen",
      cause: "defekt",
    });
    for (const n of byId.values()) {
      expect(n.title).not.toMatch(/Quelle|[.„“]/);
      expect(n.cause).not.toMatch(/Quelle|[.„“]/);
    }
  });

  it("US-QS-32 F-0153 a zone with plants and wishes is one need, not two", async () => {
    const s = setUp({ stock: { [Z2]: 1 }, wishZones: [Z2] });
    const list = await s.needs();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: `zone:${Z2}`,
      kind: "zone_without_lamp",
      cause: "1 Pflanze und 1 Wunsch ohne aktive Lampe",
    });
    expect(list[0]?.reason).toContain("1 Pflanze");
    expect(list[0]?.reason).toContain("1 Wunsch");
    // The zone is named once: "Lampe 2" reads "Zone 2" and the sentence says "Lichtzone 2", never "Lichtzone Zone 2".
    expect(list[0]?.reason).toBe(
      "Die Lichtzone 2 hat 1 Pflanze und 1 Wunsch, aber keine aktive Lampe.",
    );
  });

  it("US-QS-32 F-0153 a zone with plants only and a zone with wishes only each say what they have", async () => {
    const s = setUp({ stock: { [Z2]: 4 }, wishZones: [Z3, Z3] });
    const byId = new Map((await s.needs()).map((n) => [n.id, n]));
    expect(byId.get(`zone:${Z2}`)).toMatchObject({
      kind: "zone_without_lamp",
      cause: "4 Pflanzen ohne aktive Lampe",
    });
    expect(byId.get(`zone:${Z3}`)).toMatchObject({
      kind: "wish_without_lamp",
      cause: "2 Wünsche ohne aktive Lampe",
    });
    expect(byId.get(`zone:${Z2}`)?.reason).toBe(
      "Die Lichtzone 2 hat 4 Pflanzen, aber keine aktive Lampe.",
    );
    expect(byId.get(`zone:${Z3}`)?.reason).toBe(
      "2 Wünsche zielen auf die Lichtzone 3, die keine aktive Lampe hat.",
    );
  });

  it("US-EQU-07 a zone with specimens but no active lamp is listed; without specimens it is not", async () => {
    const s = setUp({ stock: { [Z2]: 4, [Z3]: 0 } });
    const list = await s.needs();
    expect(list).toMatchObject([{ id: `zone:${Z2}`, kind: "zone_without_lamp" }]);
    expect(list[0]?.reason).toContain("4 Pflanzen");
  });

  it("US-EQU-07 a wish with a target zone without an active lamp is listed once per zone", async () => {
    const s = setUp({ wishZones: [Z3, Z3, null] });
    expect(await s.needs()).toMatchObject([
      {
        id: `zone:${Z3}`,
        kind: "wish_without_lamp",
        reason: expect.stringContaining("2 Wünsche"),
      },
    ]);
    await s.add("Lamp", "Lampe 3 A", { lightZoneId: Z3 });
    expect(await s.needs()).toEqual([]);
  });

  it("US-EQU-07 a defective or retired device without replacement is listed; a working one of its type covers it", async () => {
    const s = setUp();
    const timer = await s.add("Timer", "Timer A");
    await s.run(equipmentSetStatus({ equipment: s.equipment }), { id: timer, status: "defective" });
    expect(await s.needs()).toMatchObject([{ id: `replace:${timer}`, kind: "no_replacement" }]);
    await s.add("Timer", "Timer B");
    expect(await s.needs()).toEqual([]);
  });

  it("US-EQU-07 a lamp is replaced only by an active lamp of its own zone", async () => {
    const s = setUp();
    const a = await s.add("Lamp", "Lampe A", { lightZoneId: Z2 });
    await s.run(equipmentSetStatus({ equipment: s.equipment }), { id: a, status: "retired" });
    await s.add("Lamp", "Lampe B", { lightZoneId: Z3 });
    expect((await s.needs()).map((n) => n.id)).toEqual([`replace:${a}`]);
    await s.add("Lamp", "Lampe C", { lightZoneId: Z2 });
    expect(await s.needs()).toEqual([]);
  });

  it("US-LIC-06 · Q-103 a daylight zone raises no need, for its plants and for the wishes that aim at it", async () => {
    const s = setUp({ stock: { [Z2]: 4 }, wishZones: [Z3, Z3], daylight: [Z2, Z3] });
    expect(await s.needs()).toEqual([]);
  });

  it("US-LIC-06 · Q-103 a daylight zone with a lamp raises no need, and a zone that is not daylight still does", async () => {
    const s = setUp({ stock: { [Z2]: 2, [Z3]: 1 }, daylight: [Z2] });
    await s.add("Lamp", "Fensterlampe", { lightZoneId: Z2 });
    expect((await s.needs()).map((n) => n.id)).toEqual([`zone:${Z3}`]);
  });

  it("US-LIC-06 · Q-103 only the zone of the mark is spared: another zone with plants and wishes is one need as before", async () => {
    const s = setUp({ stock: { [Z2]: 3, [Z3]: 5 }, wishZones: [Z2, Z3], daylight: [Z2] });
    expect(await s.needs()).toMatchObject([
      { id: `zone:${Z3}`, cause: "5 Pflanzen und 1 Wunsch ohne aktive Lampe" },
    ]);
  });

  it("US-LIC-06 · Q-103 a daylight zone does not hide the other needs: a defective lamp of it is still to be replaced", async () => {
    const s = setUp({ daylight: [Z2] });
    const lamp = await s.add("Lamp", "Fensterlampe", { lightZoneId: Z2 });
    await s.run(equipmentSetStatus({ equipment: s.equipment }), { id: lamp, status: "defective" });
    expect((await s.needs()).map((n) => n.id)).toEqual([`replace:${lamp}`]);
  });

  it("US-LIC-06 · Q-103 a zone that the keeper marks as daylight no longer raises its need, and raises it again when the mark is off", async () => {
    const plain = setUp({ stock: { [Z2]: 4 } });
    expect((await plain.needs()).map((n) => n.id)).toEqual([`zone:${Z2}`]);
    const marked = setUp({ stock: { [Z2]: 4 }, daylight: [Z2] });
    expect(await marked.needs()).toEqual([]);
  });

  it("US-EQU-07 another account sees none of it (P-04)", async () => {
    const s = setUp({ stock: { [Z2]: 4 }, wishZones: [Z3] });
    expect(await s.needs("bert")).toEqual([]);
  });
});

describe("US-SUB-01 · US-EQU-07 the substrate stock is part of what is missing", () => {
  it("US-SUB-01 a low or empty component is listed, its step is the stock entry", async () => {
    const s = setUp();
    const perlite = s.componentStock.component("Perlite");
    const bims = s.componentStock.component("Bims");
    await s.componentStock.add("anna", perlite, "2026-10-01");
    await s.componentStock.add("anna", bims, "2026-10-01");
    const first = s.componentStock.entries[0]?.id ?? "";
    await s.componentStock.setSupply("anna", first, "empty", "2026-10-02");
    expect(await s.needs()).toMatchObject([
      {
        id: `supply:${first}`,
        kind: "supply_low",
        title: "Perlite nachkaufen",
        cause: "ist leer",
        source: "Substrat-Vorrat",
        target: { kind: "stock", id: first },
      },
    ]);
    expect(await s.needs("bert")).toEqual([]);
  });

  it("US-SUB-01 a stock without a device is enough to go on to the lamps", async () => {
    const s = setUp();
    await s.componentStock.add("anna", s.componentStock.component("Perlite"), "2026-10-01");
    expect(await s.view()).toEqual({ needs: [], missingBasis: "lamp" });
  });
});

describe("US-QS-32 · US-EQU-07 · issue 1911 an empty need is unknown while it cannot be derived (P-08)", () => {
  it("US-QS-32 · issue 1911 without a device the need is unknown", async () => {
    expect(await setUp().view()).toEqual({ needs: [], missingBasis: "device" });
  });

  it("US-QS-32 · issue 1911 with a device but no lamp the need is unknown", async () => {
    const s = setUp();
    await s.add("Other", "Gießkanne");
    expect(await s.view()).toEqual({ needs: [], missingBasis: "lamp" });
  });

  it("US-QS-32 · issue 1911 with a device but no light zone the need is unknown", async () => {
    const s = setUp({ noZones: true });
    await s.add("Other", "Gießkanne");
    expect(await s.view()).toEqual({ needs: [], missingBasis: "zone" });
  });

  it("US-QS-32 · issue 1911 with a lamp and no gap found nothing is missing", async () => {
    const s = setUp();
    await s.add("Lamp", "Lampe A", { lightZoneId: Z2 });
    expect(await s.view()).toEqual({ needs: [], missingBasis: null });
  });

  it("US-QS-32 · US-LIC-06 · issue 1911 daylight zones only need no lamp, so nothing is missing", async () => {
    const s = setUp({ daylight: [Z2, Z3] });
    await s.add("Other", "Gießkanne");
    expect(await s.view()).toEqual({ needs: [], missingBasis: null });
  });

  it("US-QS-32 · issue 1911 a need that was found is listed, whatever else is not recorded", async () => {
    const s = setUp({ stock: { [Z2]: 3 } });
    await s.add("Other", "Gießkanne");
    const view = await s.view();
    expect(view.needs.map((n) => n.id)).toEqual([`zone:${Z2}`]);
    expect(view.missingBasis).toBeNull();
  });
});
