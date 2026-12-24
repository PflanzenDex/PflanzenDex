import { EQUIPMENT_LIMITS, EQUIPMENT_TYPES } from "@pflanzendex/core";
import { z } from "zod";
import { texts } from "@/shared/lib/text-rules/texts";
import { parseNumber, ungroupNumber } from "@/shared/lib/text-rules/typed-number";
import { dateValue } from "@/shared/ui/input.date-schema";
import type { EquipmentInput } from "./equipment-api";
import type { EquipmentWishInput } from "./overviews/wishes-view/wishes-api";
import { isSizeCm, POT_FORM, potInput, type PotInput } from "./equipment-form/pot-form";
import { LAMP_TYPE, POT_TYPE } from "./labels";
import table from "./equipment.de.json";

const t = texts(table);

const NOT_URL =
  "Die Produkt-ID sagt, was das Produkt ist, und ist keine Adresse: Gib keine URL ein.";

/** A price with a decimal comma or point and at most two decimals, grouped or not ("1.500,50"); empty is unknown. */
const isPrice = (v: string): boolean => {
  const [whole = "", cents, ...rest] = ungroupNumber(v).split(/[.,]/);
  return (
    rest.length === 0 &&
    whole.length >= 1 &&
    whole.length <= 6 &&
    [...whole].every((c) => c >= "0" && c <= "9") &&
    (cents === undefined ||
      (cents.length >= 1 && cents.length <= 2 && [...cents].every((c) => c >= "0" && c <= "9")))
  );
};

/**
 * The form to record equipment (US-EQU-01): fast feedback per field in German. The server operation validates again
 * (P-03). Empty stays unknown instead of guessed (P-08).
 */
export const equipmentSchema = z
  .object({
    type: z.enum(EQUIPMENT_TYPES, { error: "Wähle eine Art." }),
    name: z.string().trim().min(EQUIPMENT_LIMITS.name.min, "Gib einen Namen ein."),
    manufacturer: z.string(),
    model: z.string(),
    productId: z
      .string()
      .trim()
      .refine((v) => !v.includes("://") && !v.toLowerCase().startsWith("www."), NOT_URL),
    priceEur: z
      .string()
      .trim()
      .refine((v) => v === "" || isPrice(v), "Gib einen Preis in Euro an, zum Beispiel 49,90."),
    boughtAt: dateValue(),
    note: z.string(),
    lightZoneId: z.string(),
    diameterCm: z.string(),
    heightCm: z.string(),
    material: z.string(),
    drainage: z.enum(["unknown", "yes", "no"]),
    // The state of a device, set when a record is changed (US-QS-32); "" for a new record and a consumable.
    status: z.string(),
  })
  .superRefine((f, ctx) => {
    if (f.type === LAMP_TYPE && f.lightZoneId === "")
      ctx.addIssue({
        code: "custom",
        path: ["lightZoneId"],
        message: "Wähle die Lichtzone, in der die Lampe hängt.",
      });
    // The pot fields are checked for a pot only: a value typed before a change of type does not block another type.
    if (f.type !== POT_TYPE) return;
    for (const field of ["diameterCm", "heightCm"] as const) {
      const value = f[field].trim();
      if (value !== "" && !isSizeCm(value))
        ctx.addIssue({ code: "custom", path: [field], message: t("pot.sizeInvalid") });
    }
    if (f.material.trim().length > POT_FORM.material.max)
      ctx.addIssue({ code: "custom", path: ["material"], message: t("pot.materialTooLong") });
  });

export type EquipmentFields = z.input<typeof equipmentSchema>;

export const EMPTY_FIELDS: EquipmentFields = {
  type: "" as EquipmentFields["type"],
  name: "",
  manufacturer: "",
  model: "",
  productId: "",
  priceEur: "",
  boughtAt: "",
  note: "",
  lightZoneId: "",
  diameterCm: "",
  heightCm: "",
  material: "",
  drainage: "unknown",
  status: "",
};

/** The API input of a checked form: empty fields stay out (unknown, P-08); the pot fields go to a pot only. */
export function toEquipmentInput(f: EquipmentFields): EquipmentInput & PotInput {
  const text = (v: string) => v.trim();
  const optional = (key: "manufacturer" | "model" | "productId" | "note") =>
    text(f[key]) ? { [key]: text(f[key]) } : {};
  return {
    type: f.type,
    name: text(f.name),
    ...optional("manufacturer"),
    ...optional("model"),
    ...optional("productId"),
    ...optional("note"),
    ...(f.priceEur.trim() ? { priceEur: parseNumber(f.priceEur) } : {}),
    ...(f.boughtAt ? { boughtAt: f.boughtAt } : {}),
    ...(f.type === LAMP_TYPE && f.lightZoneId ? { lightZoneId: f.lightZoneId } : {}),
    ...(f.type === POT_TYPE ? potInput(f) : {}),
  };
}

/** Fields of the form a server refusal can point at. */
const REFUSABLE = [
  "type",
  "name",
  "productId",
  "priceEur",
  "boughtAt",
  "lightZoneId",
  "diameterCm",
  "heightCm",
  "material",
  "drainage",
] as const;
export type RefusableField = (typeof REFUSABLE)[number];

export function fieldsOfRefusal(error: {
  code: string;
  details?: { field: string }[];
}): RefusableField[] {
  const found = new Set<string>();
  if (error.code === "equipment.name_taken") found.add("name");
  if (error.code === "light_zone.not_found") found.add("lightZoneId");
  for (const d of error.details ?? []) found.add(d.field);
  return REFUSABLE.filter((f) => found.has(f));
}

/** The form to record an equipment wish (US-EQU-08): type and name are required, the rest stays unknown (P-08). */
export const wishSchema = z.object({
  type: z.enum(EQUIPMENT_TYPES, { error: "Wähle eine Art." }),
  name: z.string().trim().min(EQUIPMENT_LIMITS.name.min, "Gib einen Namen ein."),
  productId: z
    .string()
    .trim()
    .refine((v) => !v.includes("://") && !v.toLowerCase().startsWith("www."), NOT_URL),
  priceEur: z
    .string()
    .trim()
    .refine((v) => v === "" || isPrice(v), "Gib einen Preis in Euro an, zum Beispiel 49,90."),
});

export type WishFields = z.input<typeof wishSchema>;

export const EMPTY_WISH: WishFields = {
  type: "" as WishFields["type"],
  name: "",
  productId: "",
  priceEur: "",
};

/** The API input of a checked wish form: empty fields stay out (unknown, P-08). */
export function toWishInput(f: WishFields): EquipmentWishInput {
  return {
    equipmentType: f.type,
    name: f.name.trim(),
    ...(f.productId.trim() ? { productId: f.productId.trim() } : {}),
    ...(f.priceEur.trim() ? { priceEur: parseNumber(f.priceEur) } : {}),
  };
}
