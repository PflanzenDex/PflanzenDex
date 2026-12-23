import type { LightZone, ZoneStore } from "../../../light";
import type { WishStore, ZoneStockSource } from "../../../wishlist";
import { zoneEquipment } from "../../lamps/zones";
import {
  EQUIPMENT_STATUS_ACTIVE,
  EQUIPMENT_STATUS_DEFECTIVE,
  EQUIPMENT_STATUS_RETIRED,
  EQUIPMENT_TYPE_LAMP,
  SUPPLY_LEVEL_EMPTY,
  SUPPLY_LEVEL_LOW,
  type EquipmentRow,
  type EquipmentStore,
} from "../../store/types";
import { zoneLabel, zoneNameAfterZone } from "../../../light";

export type NeedKind = "supply_low" | "zone_without_lamp" | "wish_without_lamp" | "no_replacement";

/**
 * Where the step of a need is done in the app (US-QS-32, F-0153): a device's record (a consumable to buy again, a device to
 * replace), or the form of a new lamp for a light zone. Every need opens one of them: the whole row of the list is its target.
 */
export type NeedTarget =
  | { readonly kind: "device"; readonly id: string }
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

export interface NeedsDependencies {
  readonly equipment: Pick<EquipmentStore, "list">;
  readonly zones: Pick<ZoneStore, "list">;
  readonly stock: Pick<ZoneStockSource, "stock">;
  readonly wishes: Pick<WishStore, "open">;
}

const SUPPLY_WORD = { low: "wird knapp", empty: "ist leer" } as const;

function supplyNeeds(items: readonly EquipmentRow[]): Need[] {
  return items.flatMap((e): Need[] =>
    e.supply === SUPPLY_LEVEL_LOW || e.supply === SUPPLY_LEVEL_EMPTY
      ? [
          {
            id: `supply:${e.id}`,
            kind: "supply_low",
            title: `${e.name} nachkaufen`,
            cause: SUPPLY_WORD[e.supply],
            reason: `„${e.name}“ ${SUPPLY_WORD[e.supply]}.`,
            source: "Vorrat unter Geräte",
            nextAction: "Kaufe Nachschub und stelle den Vorrat danach wieder auf „Vorhanden“.",
            target: { kind: "device", id: e.id },
          },
        ]
      : [],
  );
}

/** A broken device needs a replacement when no other active device of the same type (for a lamp: of the same zone) works. */
function replacementNeeds(items: readonly EquipmentRow[]): Need[] {
  const covered = (e: EquipmentRow) =>
    items.some(
      (o) =>
        o.id !== e.id &&
        o.type === e.type &&
        o.status === EQUIPMENT_STATUS_ACTIVE &&
        (e.type !== EQUIPMENT_TYPE_LAMP || o.lightZoneId === e.lightZoneId),
    );
  return items
    .filter(
      (e) =>
        (e.status === EQUIPMENT_STATUS_DEFECTIVE || e.status === EQUIPMENT_STATUS_RETIRED) &&
        !covered(e),
    )
    .map((e) => ({
      id: `replace:${e.id}`,
      kind: "no_replacement" as const,
      title: `${e.name} ersetzen`,
      cause: e.status === EQUIPMENT_STATUS_DEFECTIVE ? "defekt" : "ausgemustert",
      reason: `„${e.name}“ ist ${e.status === EQUIPMENT_STATUS_DEFECTIVE ? "defekt" : "ausgemustert"} und kein anderes aktives Gerät übernimmt.`,
      source: "Zustand unter Geräte",
      nextAction: "Repariere das Gerät, erfasse ein Ersatzgerät oder wünsche dir eines.",
      target: { kind: "device", id: e.id },
    }));
}

const plantsOf = (n: number): string => `${n} ${n === 1 ? "Pflanze" : "Pflanzen"}`;
const wishesOf = (n: number): string => `${n} ${n === 1 ? "Wunsch" : "Wünsche"}`;

/**
 * One need per light zone without an active lamp (F-0153): the plants that live there and the wishes that aim at it are
 * counted together, so a zone is one row, not two. It is a `zone_without_lamp` while plants live there, otherwise a
 * `wish_without_lamp`. The step opens the form of a new lamp for this zone.
 */
function zoneNeed(zone: LightZone, plants: number, wishes: number): Need {
  const zoneName = zoneNameAfterZone(zone.name);
  const what = [plants > 0 ? plantsOf(plants) : "", wishes > 0 ? wishesOf(wishes) : ""]
    .filter((part) => part !== "")
    .join(" und ");
  const [reason, source] =
    plants > 0 && wishes > 0
      ? [
          `Die Lichtzone ${zoneName} hat ${plantsOf(plants)} und ${wishesOf(wishes)}, aber keine aktive Lampe.`,
          "Pflanzen je Lichtzone und Wunschliste",
        ]
      : plants > 0
        ? [
            `Die Lichtzone ${zoneName} hat ${plantsOf(plants)}, aber keine aktive Lampe.`,
            "Pflanzen je Lichtzone",
          ]
        : [
            `${wishes === 1 ? "Ein Wunsch zielt" : `${wishes} Wünsche zielen`} auf die Lichtzone ${zoneName}, die keine aktive Lampe hat.`,
            "Wunschliste",
          ];
  return {
    id: `zone:${zone.id}`,
    kind: plants > 0 ? "zone_without_lamp" : "wish_without_lamp",
    title: `Lampe für ${zoneLabel(zone.name, { inLine: true })} erfassen`,
    cause: `${what} ohne aktive Lampe`,
    reason,
    source,
    nextAction:
      plants > 0
        ? "Ordne dieser Zone eine aktive Lampe zu oder erfasse eine neue Lampe."
        : "Erfasse eine Lampe für diese Zone, bevor die Pflanze einzieht.",
    target: { kind: "zone", zoneId: zone.id },
  };
}

/**
 * "Missing / Rebuy" (US-EQU-07), purely derived on every request from the keeper's own data (P-01, NFR-04): a consumable
 * that is low or empty, a zone 2 to 4 with specimens but no active lamp, a wish whose target zone has no active lamp and
 * a broken device without replacement. A zone marked as daylight (US-LIC-06) raises none of the zone and wish items. Every
 * item names reason, source and next action (P-09) and says nothing about urgency or price (P-08). No recommendation
 * arises here (stage 2).
 */
export async function equipmentNeeds(deps: NeedsDependencies, userId: string): Promise<Need[]> {
  const [items, zoneView, zones, wishes] = await Promise.all([
    deps.equipment.list(userId),
    zoneEquipment(deps, userId),
    deps.zones.list(userId),
    deps.wishes.open(userId),
  ]);
  const lit = new Set(
    items
      .filter(
        (e) =>
          e.type === EQUIPMENT_TYPE_LAMP &&
          e.status === EQUIPMENT_STATUS_ACTIVE &&
          e.lightZoneId !== null,
      )
      .map((e) => e.lightZoneId),
  );
  const wished = new Map<string, number>();
  for (const w of wishes)
    if (w.targetZoneId !== null && !lit.has(w.targetZoneId))
      wished.set(w.targetZoneId, (wished.get(w.targetZoneId) ?? 0) + 1);
  const plantsOf = new Map(
    zoneView.zones.flatMap((z) =>
      z.note?.kind === "no_active_lamp" && z.specimens !== null ? [[z.zoneId, z.specimens]] : [],
    ),
  );
  const zoneNeeds = zones.flatMap((z): Need[] => {
    // A daylight zone needs no lamp, with or without one, so it raises no need (US-LIC-06, Q-103).
    if (z.daylight) return [];
    const plants = plantsOf.get(z.id) ?? 0;
    const wishCount = wished.get(z.id) ?? 0;
    return plants > 0 || wishCount > 0 ? [zoneNeed(z, plants, wishCount)] : [];
  });
  return [...supplyNeeds(items), ...zoneNeeds, ...replacementNeeds(items)];
}
