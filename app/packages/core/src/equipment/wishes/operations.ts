import {
  appError,
  choiceField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
  textField,
} from "../../kernel";
import { wishNameKey } from "../../wishlist";
import { priceField, productIdField } from "../record";
import {
  EQUIPMENT_LIMITS,
  EQUIPMENT_TYPE_SUBSTRATE,
  EQUIPMENT_TYPES,
  type EquipmentType,
} from "../store/types";
import type { EquipmentWishRow, EquipmentWishStore } from "./types";

export interface EquipmentWishDependencies {
  readonly wishes: EquipmentWishStore;
}

const createSchema = shape({
  equipmentType: choiceField("equipmentType", EQUIPMENT_TYPES),
  name: textField("name", EQUIPMENT_LIMITS.name),
  productId: orNull(productIdField("productId")),
  priceEur: orNull(priceField("priceEur")),
  componentId: orNull(idField("componentId")),
});

/** What the store refuses a new wish with, and the code the keeper reads for it. */
const CREATE_ERRORS = {
  name_taken: "wish.name_taken",
  component_unknown: "substrate_component.not_found",
} as const;

/**
 * Records a wish of type equipment (US-EQU-08): type and name are required, product id and price stay unknown
 * instead of guessed (P-08). The name is unique among all wishes of the account (FR-WUN-06). The wish starts open and
 * is never a plant candidate (no buffer, no zone hint). A substrate wish may name its component (US-SUB-01), no other
 * type can. Nothing is written on refusal, the same Idempotency-Key writes once (US-QS-03).
 */
export const equipmentWishCreate = (deps: EquipmentWishDependencies) =>
  defineOperation({
    name: "equipment_wish.create",
    schema: createSchema,
    run: async ({ userId }, input) => {
      if (input.componentId !== null && input.equipmentType !== EQUIPMENT_TYPE_SUBSTRATE)
        return failed(
          appError("input.invalid", {
            details: [{ field: "componentId", code: "input.invalid" }],
          }),
        );
      const r = await deps.wishes.create(userId, { ...input, nameKey: wishNameKey(input.name) });
      return typeof r === "string" ? failed(appError(CREATE_ERRORS[r])) : ok(r);
    },
  });

/** The fields "Bought" hands to the form of US-EQU-01; only what the wish knows, no date (nothing invented, P-08). */
export interface EquipmentPrefill {
  readonly type: EquipmentType;
  readonly name: string;
  readonly productId: string | null;
  readonly priceEur: number | null;
}

/**
 * What a wish hands to the form of US-EQU-01 (US-EQU-08): the app builds it from the wish row when "Gekauft" opens the
 * form, so the open form writes nothing; the operation `equipment_wish.buy` answers with the same values to the AI interface.
 */
export function equipmentPrefillOf(
  wish: Pick<EquipmentWishRow, "equipmentType" | "name" | "productId" | "priceEur">,
): EquipmentPrefill {
  return {
    type: wish.equipmentType,
    name: wish.name,
    productId: wish.productId,
    priceEur: wish.priceEur,
  };
}

const idSchema = shape({ wishId: idField("wishId") });
export const WISH_ERRORS = { not_found: "wish.not_found", not_open: "wish.not_open" } as const;

/** Discards an open equipment wish (kept, never deleted, P-10); an already discarded one is answered unchanged. */
export const equipmentWishDiscard = (deps: EquipmentWishDependencies) =>
  defineOperation({
    name: "equipment_wish.discard",
    schema: idSchema,
    run: async ({ userId }, input) => {
      const r = await deps.wishes.discard(userId, input.wishId);
      return typeof r === "string" ? failed(appError(WISH_ERRORS[r])) : ok(r);
    },
  });

/** The equipment wishes by status; the count of the open ones is separate from the plant candidates (US-EQU-08). */
export interface EquipmentWishList {
  readonly open: readonly EquipmentWishRow[];
  readonly bought: readonly EquipmentWishRow[];
  readonly discarded: readonly EquipmentWishRow[];
}

export async function equipmentWishes(
  deps: EquipmentWishDependencies,
  userId: string,
): Promise<EquipmentWishList> {
  const all = await deps.wishes.list(userId);
  const by = (status: EquipmentWishRow["status"]) => all.filter((w) => w.status === status);
  return { open: by("wishlist"), bought: by("bought"), discarded: by("discarded") };
}
