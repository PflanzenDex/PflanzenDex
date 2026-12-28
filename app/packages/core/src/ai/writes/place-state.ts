// What a write of a location or light zone shows before and after (US-KI-15, FR-KI-19): every location or light zone that
// reads differently now. A new zone or a new lux ceiling can move other zones to another number, so the answer names them
// too: a client that refers to a zone by its number (FR-KI-15) sees that the number changed (P-10).
import type { CollectionView, LocationOut, ZoneOut } from "../reads/collection/views";
import { LOCATION_WRITES, type LightWrite } from "./specs/light-write-specs";

/** The names in the answer are the keeper's free text (FR-KI-07); a path without a value names nothing. */
export const PLACE_DATA = [
  "result.name",
  "result[].name",
  "before[].name",
  "before[].lightZone.name",
  "after[].name",
  "after[].lightZone.name",
];

type Place = LocationOut | ZoneOut;

/** The entries that changed, in the order of the list; the `targets` of the write are named even when nothing changed. */
export function changedPlaces(
  write: LightWrite,
  views: { readonly before: CollectionView; readonly after: CollectionView },
  targets: readonly string[],
): { before: readonly Place[]; after: readonly Place[] } {
  const rows = (view: CollectionView): readonly Place[] =>
    LOCATION_WRITES.has(write) ? view.locationItems : view.zoneItems;
  const old = new Map(rows(views.before).map((p) => [p.id, p] as const));
  const after = rows(views.after).filter(
    (p) => targets.includes(p.id) || JSON.stringify(old.get(p.id)) !== JSON.stringify(p),
  );
  return { before: after.flatMap((p) => old.get(p.id) ?? []), after };
}
