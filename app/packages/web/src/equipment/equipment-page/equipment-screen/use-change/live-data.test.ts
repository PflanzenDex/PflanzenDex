import type { Lamp } from "@pflanzendex/core";
import { describe, expect, it } from "vitest";
import type { EquipmentData, EquipmentRow } from "../../../equipment-api";
import { withoutHidden } from "./live-data";

const lamp = (id: string): Lamp => ({ id, name: id, status: "active" });
const data = {
  items: [{ id: "a" }, { id: "b" }] as EquipmentRow[],
  zones: {
    zones: [
      { zoneId: "z", name: "Zone 2", specimens: 1, note: null, lamps: [lamp("a"), lamp("b")] },
    ],
    unassigned: [lamp("a")],
  },
  light: { limit: null, lamps: [{ id: "a" }, { id: "b" }] },
  sensors: { sensors: [{ id: "a" }, { id: "b" }], specimens: [], locations: [] },
} as unknown as EquipmentData;

describe("US-QS-32 · issue 1988 a deleted record leaves every list at once", () => {
  it("US-QS-32 nothing hidden gives the very same data back", () => {
    expect(withoutHidden(data, new Set())).toBe(data);
  });

  it("US-QS-32 a hidden record is out of the devices, the lamps of the zones, the light and the sensors", () => {
    const live = withoutHidden(data, new Set(["a"]));
    expect(live.items.map((i) => i.id)).toEqual(["b"]);
    expect(live.zones.zones[0]?.lamps.map((l) => l.id)).toEqual(["b"]);
    expect(live.zones.unassigned).toEqual([]);
    expect(live.light.lamps.map((l) => l.id)).toEqual(["b"]);
    expect(live.sensors.sensors.map((s) => s.id)).toEqual(["b"]);
  });
});
