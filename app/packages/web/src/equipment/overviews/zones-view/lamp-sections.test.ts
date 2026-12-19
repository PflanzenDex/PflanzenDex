import type { LampLight, ZoneEquipmentView } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import { lampSections } from "./lamp-sections";

const lightOf = (id: string, zoneId: string | null, extra: Partial<LampLight> = {}): LampLight => ({
  id,
  name: `Lampe ${id}`,
  status: "active",
  zone: zoneId === null ? null : { id: zoneId, name: "Zone 2", luxCeiling: 15000 },
  powerW: null,
  manufacturerLux: null,
  last: null,
  measurements: [],
  effective: null,
  check: null,
  ...extra,
});

const view: ZoneEquipmentView = {
  zones: [
    {
      zoneId: "z2",
      name: "Zone 2",
      specimens: 3,
      note: null,
      lamps: [{ id: "l1", name: "Lampe l1", status: "active" }],
    },
    { zoneId: "z3", name: "Zone 3", specimens: 0, note: null, lamps: [] },
  ],
  unassigned: [{ id: "l2", name: "Lampe l2", status: "defective" }],
};

describe("US-QS-32 · issue 1939 · F-0151 every lamp stands once, under the zone it lights", () => {
  it("US-QS-32 · F-0151 puts each lamp of the zone view under its zone, with its light values, and keeps the empty zone", () => {
    const sections = lampSections(view, { limit: null, lamps: [lightOf("l1", "z2")] });
    expect(sections.zones.map((s) => [s.zone.zoneId, s.lamps.map((p) => p.lamp.id)])).toEqual([
      ["z2", ["l1"]],
      ["z3", []],
    ]);
    expect(sections.zones[0]?.lamps[0]?.light?.id).toBe("l1");
    expect(sections.unassigned.map((p) => p.lamp.id)).toEqual(["l2"]);
    expect(sections.unassigned[0]?.light).toBeUndefined();
  });

  it("US-QS-32 · F-0151 a lamp only the light view knows (the two views load apart) stands under the zone it names, once", () => {
    const sections = lampSections(view, {
      limit: null,
      lamps: [lightOf("l1", "z2"), lightOf("l9", "z3")],
    });
    expect(sections.zones.map((s) => s.lamps.map((p) => p.lamp.id))).toEqual([["l1"], ["l9"]]);
    const all = [...sections.zones.flatMap((s) => s.lamps), ...sections.unassigned];
    expect(all.map((p) => p.lamp.id).sort()).toEqual(["l1", "l2", "l9"]);
  });

  it("US-QS-32 · F-0151 a lamp that only the light view knows and whose zone is gone stands without a zone", () => {
    const sections = lampSections(view, { limit: null, lamps: [lightOf("l8", "z7")] });
    expect(sections.unassigned.map((p) => p.lamp.id)).toEqual(["l2", "l8"]);
  });
});
