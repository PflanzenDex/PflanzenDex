import type { EquipmentData } from "../../../equipment-api";

/**
 * The page data without the records whose deletion is held or sent (US-QS-32): they leave every list and count at once, also
 * in the lamps with their zones and the sensors, while the reload that confirms it is on its way. The costs and the counts
 * derive from `items`, so they follow without a request.
 */
export function withoutHidden(data: EquipmentData, hidden: ReadonlySet<string>): EquipmentData {
  if (hidden.size === 0) return data;
  const keep = <T extends { readonly id: string }>(rows: readonly T[]): T[] =>
    rows.filter((row) => !hidden.has(row.id));
  return {
    ...data,
    items: keep(data.items),
    zones: {
      zones: data.zones.zones.map((zone) => ({ ...zone, lamps: keep(zone.lamps) })),
      unassigned: keep(data.zones.unassigned),
    },
    light: { ...data.light, lamps: keep(data.light.lamps) },
    sensors: { ...data.sensors, sensors: keep(data.sensors.sensors) },
  };
}
