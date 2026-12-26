import type { EquipmentRow, EquipmentStatus, EquipmentValues } from "./types";

/**
 * The checks of `update` for the in-memory adapter of tests: the type stays, a zone is one of the account, the name is
 * free (case-insensitive, the record itself excluded). Answers the refusal, or the fields to write (a `null` status keeps it).
 */
export function changeOf(
  rows: readonly (EquipmentRow & { userId: string })[],
  zones: readonly string[],
  row: EquipmentRow & { userId: string },
  change: EquipmentValues & { readonly status: EquipmentStatus | null },
): "type_locked" | "zone_unknown" | "name_taken" | Partial<EquipmentRow> {
  if (row.type !== change.type) return "type_locked";
  if (change.lightZoneId !== null && !zones.includes(change.lightZoneId)) return "zone_unknown";
  const key = change.name.toLowerCase();
  const other = (r: EquipmentRow & { userId: string }) =>
    r !== row && r.userId === row.userId && r.name.toLowerCase() === key;
  if (rows.some(other)) return "name_taken";
  return { ...change, status: change.status ?? row.status };
}
