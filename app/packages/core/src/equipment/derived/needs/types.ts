import type { ZoneStore } from "../../../light";
import type { WishStore, ZoneStockSource } from "../../../wishlist";
import type { EquipmentStore } from "../../store/types";
import type { ComponentStockStore } from "../../supply/substrate";

export type NeedKind = "supply_low" | "zone_without_lamp" | "wish_without_lamp" | "no_replacement";

/**
 * Where the step of a need is done in the app (US-QS-32, F-0153): a device's record (a consumable to buy again, a device to
 * replace), the entry of the substrate stock (US-SUB-01), or the form of a new lamp for a light zone. Every need opens one of
 * them: the whole row of the list is its target.
 */
export type NeedTarget =
  | { readonly kind: "device"; readonly id: string }
  | { readonly kind: "stock"; readonly id: string }
  | { readonly kind: "zone"; readonly zoneId: string };

/** One thing that is missing: why (reason and source in the keeper's own data) and what to do next (P-09). */
export interface Need {
  /** Stable per cause (`supply:<id>`, `zone:<id>`, `replace:<id>`), so lists can be compared. */
  readonly id: string;
  readonly kind: NeedKind;
  /** The step in a few words, the row title of the list: "Aroid-Mix nachkaufen" (F-0153, US-QS-32). */
  readonly title: string;
  /** Why, in one short line, the meta line of the row: "wird knapp", "14 Pflanzen und 6 Wünsche ohne aktive Lampe". */
  readonly cause: string;
  /** The reason as a full sentence (for the AI client and for a recommendation). */
  readonly reason: string;
  /** Where the reason comes from, in the keeper's words. */
  readonly source: string;
  /** The step as a full sentence (for the AI client and for a recommendation). */
  readonly nextAction: string;
  /** The place where the next action is done; the title and the target always agree (US-QS-32). */
  readonly target: NeedTarget;
}

/** What the derivation still lacks while it finds nothing: then the need is unknown, not empty (P-08, issue 1911). */
export type NeedBasis = "device" | "zone" | "lamp";

export interface NeedView {
  readonly needs: Need[];
  /** `null`: the answer is reliable, because something is missing or the records suffice to say that nothing is. */
  readonly missingBasis: NeedBasis | null;
}

export interface NeedsDependencies {
  readonly equipment: Pick<EquipmentStore, "list">;
  readonly zones: Pick<ZoneStore, "list">;
  readonly stock: Pick<ZoneStockSource, "stock">;
  readonly wishes: Pick<WishStore, "open">;
  readonly componentStock: Pick<ComponentStockStore, "list">;
}
