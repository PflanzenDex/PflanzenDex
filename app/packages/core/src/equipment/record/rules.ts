import type { ErrorDetail } from "../../kernel";
import { CONSUMABLE_TYPES, LAMP_TYPE, POT_TYPE, type EquipmentValues } from "../store/types";

const POT_FIELDS = ["diameterCm", "heightCm", "material", "drainage"] as const;

/**
 * The rules that tie the optional fields of a record to its type (DM-EQU-01, DM-EQU-02, DM-EQU-05): a lamp belongs to
 * exactly one light zone, no other type to any; the pot fields belong to a pot only; a consumable has no state.
 * Returns the refused fields (empty = fine), shared by recording and changing a record (US-EQU-01, US-QS-32).
 */
export function refusedFields(
  input: EquipmentValues,
  status: string | null = null,
): readonly ErrorDetail[] {
  if ((input.type === LAMP_TYPE) !== (input.lightZoneId !== null))
    return [{ field: "lightZoneId", code: "input.invalid" }];
  const refused: ErrorDetail[] = POT_FIELDS.filter(
    (field) => input.type !== POT_TYPE && input[field] !== null,
  ).map((field) => ({ field, code: "input.invalid" as const }));
  if (status !== null && CONSUMABLE_TYPES.includes(input.type))
    refused.push({ field: "status", code: "input.invalid" });
  return refused;
}
