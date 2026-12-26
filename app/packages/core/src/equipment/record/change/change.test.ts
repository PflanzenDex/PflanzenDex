import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { equipmentRecord } from "../record";
import { InMemoryEquipment } from "../../store/test-helpers";
import { equipmentDelete, equipmentUpdate } from "./index";

const ZONE = "00000000-0000-4000-8000-0000000000a1";
const OTHER_ZONE = "00000000-0000-4000-8000-0000000000a2";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
let equipment: InMemoryEquipment;
let idem: InMemoryIdempotencyStore;
let counter = 0;

const run = (
  op: ReturnType<typeof equipmentUpdate>,
  input: unknown,
  context = anna,
  key?: string,
) => execute(op, { idempotency: idem }, { context, input, idempotencyKey: key ?? `k${++counter}` });
const record = (input: unknown, context = anna) =>
  execute(
    equipmentRecord({ equipment }),
    { idempotency: idem },
    { context, input, idempotencyKey: `r${++counter}` },
  );
const update = (input: unknown, context = anna, key?: string) =>
  run(equipmentUpdate({ equipment }), input, context, key);
const remove = (input: unknown, context = anna, key?: string) =>
  execute(
    equipmentDelete({ equipment }),
    { idempotency: idem },
    { context, input, idempotencyKey: key ?? `k${++counter}` },
  );

/** One record of every kind, as the keeper records them (US-EQU-01). */
const KINDS = [
  { type: "Lamp", name: "Grow 100", lightZoneId: ZONE, manufacturer: "Acme" },
  { type: "Timer", name: "Zeitschaltuhr" },
  { type: "Sensor", name: "Bodensensor" },
  { type: "Ventilation", name: "Lüfter" },
  { type: "Pump", name: "Pumpe" },
  { type: "Pot", name: "Topf 12", diameterCm: 12, material: "Ton", drainage: true },
  { type: "Substrate", name: "Erde" },
  { type: "Fertilizer", name: "Dünger" },
  { type: "Plant agent", name: "Neemöl" },
  { type: "Other", name: "Zubehör" },
] as const;

async function recorded(input: Record<string, unknown>): Promise<{ id: string }> {
  const r = await record(input);
  if (!r.ok) throw new Error(`not recorded: ${JSON.stringify(r)}`);
  return r.value as { id: string };
}

beforeEach(() => {
  equipment = new InMemoryEquipment({ anna: [ZONE, OTHER_ZONE], ben: [ZONE] });
  idem = new InMemoryIdempotencyStore();
});

describe("US-QS-32 change equipment (US-EQU-01, P-03)", () => {
  it.each(KINDS)("US-QS-32 edit changes every field of a $type", async (kind) => {
    const { id } = await recorded(kind);
    const input = {
      ...kind,
      id,
      name: `${kind.name} neu`,
      model: "G-200",
      productId: "4006381333931",
      priceEur: 19.9,
      boughtAt: "2026-04-02",
      note: "Neu beschriftet",
    };
    const r = await update(input);
    expect(r).toMatchObject({
      ok: true,
      value: {
        id,
        type: kind.type,
        name: `${kind.name} neu`,
        model: "G-200",
        priceEur: 19.9,
        boughtAt: "2026-04-02",
        note: "Neu beschriftet",
      },
    });
    expect((await equipment.list("anna")).map((e) => e.name)).toContain(`${kind.name} neu`);
  });

  it("US-QS-32 a field that is left out becomes unknown again (P-08)", async () => {
    const { id } = await recorded({
      type: "Timer",
      name: "Uhr",
      manufacturer: "Acme",
      priceEur: 5,
    });
    const r = await update({ id, type: "Timer", name: "Uhr" });
    expect(r).toMatchObject({ ok: true, value: { manufacturer: null, priceEur: null } });
  });

  it("US-QS-32 edit moves a lamp to another light zone and sets the state of a device", async () => {
    const { id } = await recorded(KINDS[0]);
    const r = await update({ ...KINDS[0], id, lightZoneId: OTHER_ZONE, status: "defective" });
    expect(r).toMatchObject({
      ok: true,
      value: { lightZoneId: OTHER_ZONE, status: "defective" },
    });
  });

  it("US-QS-32 a missing state keeps the state; a consumable has none", async () => {
    const { id } = await recorded(KINDS[1]);
    await update({ ...KINDS[1], id, status: "retired" });
    expect(await update({ ...KINDS[1], id })).toMatchObject({
      ok: true,
      value: { status: "retired" },
    });
    const agent = await recorded(KINDS[7]);
    expect(await update({ ...KINDS[7], id: agent.id })).toMatchObject({
      ok: true,
      value: { status: null },
    });
    const before = equipment.writes;
    expect(await update({ ...KINDS[7], id: agent.id, status: "active" })).toMatchObject({
      ok: false,
      error: { code: "input.invalid", details: [{ field: "status" }] },
    });
    expect(equipment.writes).toBe(before);
  });

  it("US-QS-32 invalid input writes nothing: lamp without zone, zone on a timer, pot fields on a timer", async () => {
    const lamp = await recorded(KINDS[0]);
    const timer = await recorded(KINDS[1]);
    const before = equipment.writes;
    expect(await update({ ...KINDS[0], id: lamp.id, lightZoneId: undefined })).toMatchObject({
      ok: false,
      error: { code: "input.invalid", details: [{ field: "lightZoneId" }] },
    });
    expect(await update({ ...KINDS[1], id: timer.id, lightZoneId: ZONE })).toMatchObject({
      ok: false,
      error: { code: "input.invalid", details: [{ field: "lightZoneId" }] },
    });
    expect(await update({ ...KINDS[1], id: timer.id, diameterCm: 12 })).toMatchObject({
      ok: false,
      error: { code: "input.invalid", details: [{ field: "diameterCm" }] },
    });
    expect(await update({ ...KINDS[1], id: timer.id, name: "" })).toMatchObject({ ok: false });
    expect(
      await update({ ...KINDS[1], id: timer.id, productId: "https://shop.example" }),
    ).toMatchObject({
      ok: false,
    });
    expect(equipment.writes).toBe(before);
  });

  it("US-QS-32 the type of a record never changes", async () => {
    const { id } = await recorded(KINDS[1]);
    expect(await update({ type: "Pump", name: "Uhr", id })).toMatchObject({
      ok: false,
      error: { code: "equipment.type_locked" },
    });
    expect((await equipment.list("anna")).find((e) => e.id === id)?.type).toBe("Timer");
  });

  it("US-QS-32 a name that another record has is refused; the own name stays allowed", async () => {
    await recorded(KINDS[1]);
    const { id } = await recorded(KINDS[4]);
    expect(await update({ ...KINDS[4], id, name: "ZEITSCHALTUHR" })).toMatchObject({
      ok: false,
      error: { code: "equipment.name_taken" },
    });
    expect(await update({ ...KINDS[4], id, name: "PUMPE" })).toMatchObject({ ok: true });
  });

  it("US-QS-32 a zone of another account looks unknown (P-04)", async () => {
    const { id } = await recorded(KINDS[0]);
    const r = await update({
      ...KINDS[0],
      id,
      lightZoneId: "00000000-0000-4000-8000-0000000000ff",
    });
    expect(r).toMatchObject({ ok: false, error: { code: "light_zone.not_found" } });
  });

  it("US-QS-32 another account cannot change or delete a record (P-04)", async () => {
    const { id } = await recorded(KINDS[1]);
    expect(await update({ ...KINDS[1], id, name: "Fremd" }, ben)).toMatchObject({
      ok: false,
      error: { code: "equipment.not_found" },
    });
    expect(await remove({ id }, ben)).toMatchObject({
      ok: false,
      error: { code: "equipment.not_found" },
    });
    expect((await equipment.list("anna")).map((e) => e.name)).toEqual(["Zeitschaltuhr"]);
  });

  it("US-QS-32 the same Idempotency-Key writes once", async () => {
    const { id } = await recorded(KINDS[1]);
    await update({ ...KINDS[1], id, name: "Eins" }, anna, "same");
    const writes = equipment.writes;
    await update({ ...KINDS[1], id, name: "Zwei" }, anna, "same");
    expect(equipment.writes).toBe(writes);
    expect((await equipment.list("anna"))[0]?.name).toBe("Eins");
  });
});

describe("US-QS-32 delete equipment (US-EQU-01, P-10)", () => {
  it.each(KINDS)("US-QS-32 delete removes a $type and nothing else", async (kind) => {
    const keep = await recorded({ type: "Other", name: "Bleibt" });
    const { id } = await recorded(kind);
    expect(await remove({ id })).toMatchObject({ ok: true, value: { id } });
    expect((await equipment.list("anna")).map((e) => e.id)).toEqual([keep.id]);
  });

  it("US-QS-32 a gone record answers not_found, so a second call deletes nothing", async () => {
    const { id } = await recorded(KINDS[1]);
    await remove({ id });
    const other = await recorded(KINDS[4]);
    expect(await remove({ id })).toMatchObject({
      ok: false,
      error: { code: "equipment.not_found" },
    });
    expect((await equipment.list("anna")).map((e) => e.id)).toEqual([other.id]);
  });

  it("US-QS-32 a pot that holds a plant stays", async () => {
    const { id } = await recorded(KINDS[5]);
    equipment.held.add(id);
    expect(await remove({ id })).toMatchObject({ ok: false, error: { code: "equipment.in_use" } });
    expect(await equipment.list("anna")).toHaveLength(1);
  });

  it("US-QS-32 the same Idempotency-Key deletes once and answers the same", async () => {
    const { id } = await recorded(KINDS[1]);
    expect(await remove({ id }, anna, "del")).toMatchObject({ ok: true });
    const writes = equipment.writes;
    expect(await remove({ id }, anna, "del")).toMatchObject({ ok: true, value: { id } });
    expect(equipment.writes).toBe(writes);
  });

  it("US-QS-32 an id that is no UUID is refused", async () => {
    expect(await remove({ id: "x" })).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
  });
});
