import { useFeatures } from "@/shared/data";
import {
  GROUP_PARAM,
  MANAGE_PARAM,
  SAMMLUNG_VIEW_KEY,
} from "@/shared/patterns/navigation/navigation/sammlung-address";
import { readStored } from "@/shared/platform/browser/storage";

/*
 * The mode of "Sammlung" (US-QS-14) without its labels and hooks of the area: the start frame reads it, so this module stays
 * light (issue 2252). `sammlung-view.ts` builds on it, so the start, the route's fallback and the page pick the same mode.
 */

export type SammlungView = "plants" | "species" | "wishlist" | "equipment";
/** The modes of the switch, in its order. */
export const VIEW_IDS: readonly SammlungView[] = ["plants", "species", "wishlist", "equipment"];
/** The query parameter of the mode in the address, e.g. `/collection?view=species`. */
export const VIEW_PARAM = "view";

const parse = (v: string | null): SammlungView | null => VIEW_IDS.find((id) => id === v) ?? null;

/**
 * Whether a mode is offered: Wunschliste and Geräte follow the keeper's switches of the wishlist and the equipment (US-ONB-09);
 * the plants and the species always are. Before the account is loaded every function counts as on.
 */
export function useOfferedView(): (v: SammlungView) => boolean {
  const features = useFeatures();
  const offered: Partial<Record<SammlungView, boolean>> = {
    wishlist: features?.wishlist !== false,
    equipment: features?.equipment !== false,
  };
  return (v) => offered[v] ?? true;
}

/**
 * The mode the address, the device and the switches give, as a plain function: from the address, else the one remembered on
 * this device, else the plants; a mode that is not offered (US-ONB-09) falls back to the plants.
 */
export function sammlungViewOf(
  search: string,
  stored: string | null,
  offered: (v: SammlungView) => boolean,
): SammlungView {
  const asked = parse(new URLSearchParams(search).get(VIEW_PARAM)) ?? parse(stored) ?? "plants";
  return offered(asked) ? asked : "plants";
}

/** What the loading picture of "Sammlung" depends on: the mode, the grouping and the open locations (`manage=locations`). */
export type CollectionShape = { view: SammlungView; group: string; managing: boolean };

export function collectionShapeOf(
  search: string,
  stored: string | null,
  offered: (v: SammlungView) => boolean,
): CollectionShape {
  const params = new URLSearchParams(search);
  const view = sammlungViewOf(search, stored, offered);
  return {
    view,
    group: params.get(GROUP_PARAM) ?? "all",
    managing: view === "plants" && params.get(MANAGE_PARAM) === "locations",
  };
}

/** The shape of the address as the device and the switches give it, for the start frame (issue 2252). */
export function useCollectionShape(search: string): CollectionShape {
  return collectionShapeOf(search, readStored(SAMMLUNG_VIEW_KEY) ?? null, useOfferedView());
}
