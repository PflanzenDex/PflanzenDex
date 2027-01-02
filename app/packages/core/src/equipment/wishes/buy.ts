import {
  appError,
  calendarDateField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
} from "../../kernel";
import { WISH_STATUS_WISHLIST } from "../../wishlist";
import { EQUIPMENT_TYPE_SUBSTRATE } from "../store/types";
import type { ComponentStockStore, StockEntry } from "../supply/substrate";
import {
  equipmentPrefillOf,
  WISH_ERRORS,
  type EquipmentPrefill,
  type EquipmentWishDependencies,
} from "./operations";
import type { EquipmentWishRow } from "./types";

export interface EquipmentWishBuyDependencies extends EquipmentWishDependencies {
  readonly componentStock: Pick<ComponentStockStore, "refill">;
}

export interface EquipmentWishBuyResult {
  readonly wish: EquipmentWishRow;
  /** `false`: the wish was bought already, nothing was written again. */
  readonly changed: boolean;
  readonly prefill: EquipmentPrefill;
  /** The stock entry that a substrate wish refilled; `null` for any other kind. */
  readonly stock: StockEntry | null;
  readonly hint: { readonly text: string; readonly nextAction: string };
}

// `on` is optional: an AI client or an old caller that sends none leaves the purchase date empty (P-08).
const buySchema = shape({ wishId: idField("wishId"), on: orNull(calendarDateField("on")) });

/**
 * An open substrate wish fills the stock instead of asking for a device record (US-SUB-01). It runs before the wish
 * changes, so a retry after a failure in between does both again; filling twice changes nothing.
 */
async function refill(
  deps: EquipmentWishBuyDependencies,
  userId: string,
  { wishId, on }: { wishId: string; on: string | null },
): Promise<StockEntry | null> {
  const wish = (await deps.wishes.list(userId)).find((w) => w.id === wishId);
  if (wish?.status !== WISH_STATUS_WISHLIST || wish.equipmentType !== EQUIPMENT_TYPE_SUBSTRATE)
    return null;
  const { componentId, name, productId } = wish;
  return deps.componentStock.refill(userId, { componentId, name, productId, on });
}

function hintFor(wish: EquipmentWishRow, changed: boolean, stock: StockEntry | null) {
  const substrate = wish.equipmentType === EQUIPMENT_TYPE_SUBSTRATE;
  if (!changed)
    return {
      text: `„${wish.name}“ war schon als gekauft vermerkt; es wurde nichts geändert.`,
      nextAction: substrate
        ? "Den Stand findest du in deinem Substrat-Vorrat."
        : "Erfasse das Gerät: Name, Produkt-ID, Art und Preis sind vorausgefüllt, das Kaufdatum trägst du selbst ein.",
    };
  if (stock)
    return {
      text: `„${stock.name}“ steht jetzt als „Vorhanden“ in deinem Substrat-Vorrat.`,
      nextAction: "Ergänze dort Hersteller und Preis, wenn du magst.",
    };
  return {
    text: `„${wish.name}“ ist als gekauft vermerkt und steht nicht mehr unter den offenen Wünschen.`,
    nextAction:
      "Erfasse das Gerät: Name, Produkt-ID, Art und Preis sind vorausgefüllt, das Kaufdatum trägst du selbst ein.",
  };
}

/**
 * "Bought" for an equipment wish (US-EQU-08): the open wish becomes `bought` (kept under the bought wishes, P-10) and
 * the answer carries the prefill for the equipment form: name, product id, type and the price if the wish had one. The
 * price goes into the cost view (US-EQU-09) only once the equipment is recorded; without a price nothing is invented.
 * A substrate wish needs no form: its component stands in the stock as `available` afterwards (US-SUB-01).
 * The keeper's local purchase date `on` (`YYYY-MM-DD`) is stored with the change; without it the date stays empty. A
 * repeated call changes nothing, its date included. Idempotent like `wish.buy`; a discarded wish is `wish.not_open`.
 */
export const equipmentWishBuy = (deps: EquipmentWishBuyDependencies) =>
  defineOperation({
    name: "equipment_wish.buy",
    schema: buySchema,
    run: async ({ userId }, input) => {
      const stock = await refill(deps, userId, input);
      const r = await deps.wishes.buy(userId, input.wishId, input.on);
      if (typeof r === "string") return failed(appError(WISH_ERRORS[r]));
      return ok<EquipmentWishBuyResult>({
        ...r,
        prefill: equipmentPrefillOf(r.wish),
        stock,
        hint: hintFor(r.wish, r.changed, stock),
      });
    },
  });
