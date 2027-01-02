import { EQUIPMENT_TYPE_SUBSTRATE } from "@pflanzendex/core";
import { parseNumber } from "@/shared/lib/text-rules/typed-number";
import { typed } from "../../../equipment-form/row-fields";
import { EMPTY_FIELDS, fieldsOfRefusal, type EquipmentFields } from "../../../schemas";
import type { StockDetails, StockEntry } from "../substrate-api";

/**
 * The fields of a stock entry in the form of a piece of equipment (US-SUB-01): the details have the same rules (DM-EQU-01).
 * The name is the one the app shows; the kind is not part of the form.
 */
export const fieldsOfEntry = (entry: StockEntry): EquipmentFields => ({
  ...EMPTY_FIELDS,
  type: EQUIPMENT_TYPE_SUBSTRATE,
  name: entry.name,
  manufacturer: entry.manufacturer ?? "",
  model: entry.model ?? "",
  productId: entry.productId ?? "",
  priceEur: typed(entry.priceEur),
  boughtAt: entry.boughtAt ?? "",
  note: entry.note ?? "",
});

/** What the server stores: empty is unknown (P-08), and the component's own name is no name of the keeper. */
export function toStockDetails(fields: EquipmentFields, componentName: string): StockDetails {
  const text = (value: string) => value.trim() || null;
  const name = fields.name.trim();
  return {
    ownName: name === componentName ? null : name,
    manufacturer: text(fields.manufacturer),
    model: text(fields.model),
    productId: text(fields.productId),
    priceEur: fields.priceEur.trim() ? parseNumber(fields.priceEur) : null,
    boughtAt: fields.boughtAt || null,
    note: text(fields.note),
  };
}

/** A refusal names the fields of the operation: the keeper's name is the field "Name" of the form. */
export const fieldsOfStockRefusal = (error: { code: string; details?: { field: string }[] }) =>
  fieldsOfRefusal({
    code: error.code,
    details: (error.details ?? []).map((d) => (d.field === "ownName" ? { field: "name" } : d)),
  });
