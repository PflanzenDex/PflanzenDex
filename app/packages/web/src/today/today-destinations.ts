import type { TodayItem, TodayTarget } from "@pflanzendex/core";
import type { LinkTarget } from "@/shared/patterns/navigation/navigation/navigation";
// Only the paths: the navigation module as a whole would join the entry chunk through this file (bundle budget, DS-08).
import { PATHS } from "@/shared/patterns/navigation/navigation/paths";
import { deviceAddress } from "@/shared/patterns/navigation/navigation/device-address";
import {
  PLANT_TAB_PARAM,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/plant-address";
import type { TodaySection } from "@/shared/patterns/navigation/navigation/navigation";

/** Where an action leads: the app wires the destination to a view (the modules do not know each other). */
export type TodayDestination = TodayTarget | "collection";

/**
 * Where a row of "Heute" leads (US-QS-32): a view, which the row links to by its address; an address of its own, such as the
 * wishlist mode or one device (F-0021); or a list of "Heute", which is a page pushed in its stack (US-QS-18, DS-58).
 */
export type TodayOpens =
  { readonly view: LinkTarget } | { readonly address: string } | { readonly page: TodaySection };

/** The mode "Wunschliste" of the Sammlung; the same address as `WISHLIST_MODE_ADDRESS` (the test holds them together). */
const WISHLIST_ADDRESS = `${PATHS.collection}?view=wishlist`;
/** The mode "Geräte" of the Sammlung (US-EQU-04); the record of a device is a page of its own, `/collection/device/<id>`. */
const EQUIPMENT_ADDRESS = `${PATHS.collection}?view=equipment`;
/** The prefix of the id of a check item of a device: `equipment-check:<id>` (core `equipmentCheckItems`). */
const EQUIPMENT_CHECK_PREFIX = "equipment-check:";

/**
 * Every destination opens one place; a task leads to what its button names (US-QS-32, F-0021, SG-COPY-02): the wishlist task
 * to the wishlist mode of the Sammlung, the device task to the mode "Geräte"; measuring stays in the Sammlung (US-QS-14, US-QS-04).
 */
export const OPENS: Record<TodayDestination, TodayOpens> = {
  treatments: { page: "treatments" },
  hints: { page: "hints" },
  care_phases: { view: "carePhases" },
  measurements: { view: "collection" },
  wishlist: { address: WISHLIST_ADDRESS },
  equipment: { address: EQUIPMENT_ADDRESS },
  variegation: { view: "collection" },
  collection: { view: "collection" },
};

/** The events of "Panaschierung" on the page of a plant: the tab "Verlauf" with that list (US-VAR-07, US-VAR-08). */
const VARIEGATION_HISTORY = `?${PLANT_TAB_PARAM}=verlauf&course=variegation`;

/**
 * Where one task leads. A variegation warning leads to the variegation history of its plant (US-VAR-08). A check of a device
 * leads to the page of that device (`/collection/device/<id>`, US-EQU-01), so the lamp
 * is in view when the keeper arrives (F-0021). A conspicuous plant leads to its own page, where its readings and notes are; the
 * plan of a treatment stands beside the row (US-QS-04). Every other task leads to the place of its destination;
 * a target that only a newer server knows leads nowhere.
 */
export function opensOf(
  item: Pick<TodayItem, "id" | "kind" | "target"> & Partial<Pick<TodayItem, "specimenId">>,
): TodayOpens | undefined {
  if (item.kind === "measurement_conspicuous" && item.specimenId)
    return { address: plantAddress(item.specimenId) };
  if (item.kind === "variegation_warning" && item.specimenId)
    return { address: plantAddress(item.specimenId, VARIEGATION_HISTORY) };
  if (item.kind === "equipment_check_due" && item.id.startsWith(EQUIPMENT_CHECK_PREFIX)) {
    const device = item.id.slice(EQUIPMENT_CHECK_PREFIX.length);
    return { address: deviceAddress(device) };
  }
  return Object.hasOwn(OPENS, item.target) ? OPENS[item.target] : undefined;
}
