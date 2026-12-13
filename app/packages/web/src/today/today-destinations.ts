import type { TodayItem, TodayTarget } from "@pflanzendex/core";
import type { LinkTarget } from "@/shared/patterns/navigation/navigation/navigation";
// Only the paths: the navigation module as a whole would join the entry chunk through this file (bundle budget, DS-08).
import { PATHS } from "@/shared/patterns/navigation/navigation/paths";

/** Where an action leads: the app wires the destination to a view (the modules do not know each other). */
export type TodayDestination = TodayTarget | "collection";

/**
 * Where a row of "Heute" leads (US-QS-32): a view, which the row links to by its address; an address of its own, such as the
 * wishlist mode or one device (F-0021); or a layer of the same page, which the row opens in place. A layer needs the element
 * that opened it, so the focus returns to the row when the layer closes (US-QS-15).
 */
export type TodayOpens =
  | { readonly view: LinkTarget }
  | { readonly address: string }
  | { readonly layer: "treatments" | "hints" };

/** The mode "Wunschliste" of the Sammlung; the same address as `WISHLIST_MODE_ADDRESS` (the test holds them together). */
const WISHLIST_ADDRESS = `${PATHS.collection}?view=wishlist`;
/** The mode "Geräte" of the Sammlung (US-EQU-04); a device's record opens above it as the layer `item-<id>`. */
const EQUIPMENT_ADDRESS = `${PATHS.collection}?view=equipment`;
/** The prefix of the layer of one device (`?sheet=item-<id>`), as the equipment view reads it (US-QS-22). */
const EQUIPMENT_ITEM_SHEET = "item-";
/** The prefix of the id of a check item of a device: `equipment-check:<id>` (core `equipmentCheckItems`). */
const EQUIPMENT_CHECK_PREFIX = "equipment-check:";

/**
 * Every destination opens one place; a task leads to what its button names (US-QS-32, F-0021, SG-COPY-02): the wishlist task
 * to the wishlist mode of the Sammlung, the device task to the mode "Geräte"; measuring stays in the Sammlung (US-QS-14, US-QS-04).
 */
export const OPENS: Record<TodayDestination, TodayOpens> = {
  treatments: { layer: "treatments" },
  hints: { layer: "hints" },
  care_phases: { view: "carePhases" },
  measurements: { view: "collection" },
  wishlist: { address: WISHLIST_ADDRESS },
  equipment: { address: EQUIPMENT_ADDRESS },
  collection: { view: "collection" },
};

/**
 * Where one task leads. A check of a device leads to that device's record in "Geräte", so the lamp is in view when the keeper
 * arrives (F-0021); every other task leads to the place of its destination.
 */
export function opensOf(item: Pick<TodayItem, "id" | "kind" | "target">): TodayOpens {
  if (item.kind === "equipment_check_due" && item.id.startsWith(EQUIPMENT_CHECK_PREFIX)) {
    const device = item.id.slice(EQUIPMENT_CHECK_PREFIX.length);
    return {
      address: `${EQUIPMENT_ADDRESS}&sheet=${EQUIPMENT_ITEM_SHEET}${encodeURIComponent(device)}`,
    };
  }
  return OPENS[item.target];
}
