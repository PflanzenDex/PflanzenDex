import type {
  Lamp,
  LampLight,
  LampLightView,
  ZoneEquipment,
  ZoneEquipmentView,
} from "@pflanzendex/core";

/** A lamp with what the light view knows of it: its power and measurements (`undefined` while that view has not loaded it). */
export interface PlacedLamp {
  lamp: Lamp;
  light: LampLight | undefined;
}

export interface ZoneSectionData {
  zone: ZoneEquipment;
  lamps: PlacedLamp[];
}

export interface LampSections {
  zones: ZoneSectionData[];
  unassigned: PlacedLamp[];
}

/**
 * The sections of "Lampen und Zonen" (US-QS-32, issue 1939, F-0151): each lamp stands once, under the zone it lights, with
 * its light values joined from the light view. The two views load apart, so a lamp that only the light view knows stands
 * under the zone it names, or without a zone when that zone is not there (P-10: no lamp drops out).
 */
export function lampSections(view: ZoneEquipmentView, light: LampLightView): LampSections {
  const byId = new Map(light.lamps.map((l) => [l.id, l]));
  const placed = new Set<string>();
  const place = (lamp: Lamp): PlacedLamp => {
    placed.add(lamp.id);
    return { lamp, light: byId.get(lamp.id) };
  };
  const zones = view.zones.map((zone) => ({ zone, lamps: zone.lamps.map(place) }));
  const unassigned = view.unassigned.map(place);
  for (const l of light.lamps) {
    if (placed.has(l.id)) continue;
    const lamp = { id: l.id, name: l.name, status: l.status };
    const target = zones.find((s) => s.zone.zoneId === l.zone?.id)?.lamps ?? unassigned;
    target.push({ lamp, light: l });
  }
  return { zones, unassigned };
}
