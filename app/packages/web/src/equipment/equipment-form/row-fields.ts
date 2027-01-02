import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import type { EquipmentInput, EquipmentRow, EquipmentStatus } from "../equipment-api";
import { STATUS_LABELS } from "../labels";
import { EMPTY_FIELDS, toEquipmentInput, type EquipmentFields } from "../schemas";
import type { PotInput } from "./pot-form";

/**
 * The input of a change of a record (US-QS-32): the whole form, as the one that recorded it. A field left empty is unknown
 * again (P-08); `status` is there for a device only (a consumable has none).
 */
export type ChangeInput = EquipmentInput & PotInput & { status?: EquipmentStatus };

/** A stored decimal as the keeper types it: a decimal comma, thousands grouped (US-QS-32, SG-FMT-02). */
export const typed = (value: number | null): string =>
  value === null ? "" : groupNumber(String(value).replace(".", ","));

/** The form fields of a stored record, so "Bearbeiten" opens the form of "Neues Gerät" prefilled for every kind (US-QS-32). */
export function fieldsOfRow(item: EquipmentRow): EquipmentFields {
  return {
    ...EMPTY_FIELDS,
    type: item.type,
    name: item.name,
    manufacturer: item.manufacturer ?? "",
    model: item.model ?? "",
    productId: item.productId ?? "",
    priceEur: typed(item.priceEur),
    boughtAt: item.boughtAt ?? "",
    note: item.note ?? "",
    lightZoneId: item.lightZoneId ?? "",
    diameterCm: typed(item.diameterCm),
    heightCm: typed(item.heightCm),
    material: item.material ?? "",
    drainage: item.drainage === null ? "unknown" : item.drainage ? "yes" : "no",
    status: item.status ?? "",
  };
}

/** The API input of a checked change: the form of a record and, for a device, its state. */
export function toChangeInput(fields: EquipmentFields): ChangeInput {
  const status = fields.status as EquipmentStatus;
  return { ...toEquipmentInput(fields), ...(status in STATUS_LABELS ? { status } : {}) };
}
