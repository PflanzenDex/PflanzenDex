import {
  CarePhasesSkeleton,
  CollectionPageSkeleton,
  EquipmentOverviewSkeleton,
  LightPageSkeleton,
  PokedexPageSkeleton,
  WishlistListSkeleton,
} from "@/shared/patterns/skeletons/collection-mode-skeletons/collection-mode-skeletons";
import { useAccountId, useFeature } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { rememberedRestock } from "@/shared/platform/browser/restock-lines/restock-lines";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { useCollectionShape, type CollectionShape } from "../collection-mode";
import table from "./collection-mode-body.de.json";

/*
 * The body of "Sammlung" while it loads (SG-STATE-02, issue 2252). The start frame, the route's fallback and the area's own
 * waiting draw it, so each mode has one skeleton. A chunk of its own: the start frame loads it, the first load has no room
 * for the shapes of all modes (DS-08).
 */

const t = texts(table);

/** The name of the loading state of the equipment, which the read pages of the equipment take too. */
export const EQUIPMENT_LOADING = t("loading.equipment");

/** The modes and arrangements the shape compares, as values (FR-QG-12), the same names as the area's wiring uses. */
const MODE = {
  plants: "plants",
  species: "species",
  wishlist: "wishlist",
  equipment: "equipment",
} as const;
const GROUP = { phase: "phase" } as const;

/** The wishlist with the restock card as this device showed it to this account the last time (issue 3139). */
function WishlistModeSkeleton() {
  const discover = useFeature("discover");
  const lines = rememberedRestock(useAccountId());
  return <WishlistListSkeleton label={t("loading.wishlist")} discover={discover} lines={lines} />;
}

/** The skeleton of the mode the shape names, with the mode's own layout (DS-52, DS-53, issue 1727). */
function ModeSkeleton({ shape }: { shape: CollectionShape }) {
  if (shape.managing) return <LightPageSkeleton label={t("loading.light")} />;
  if (shape.view === MODE.wishlist) return <WishlistModeSkeleton />;
  if (shape.view === MODE.equipment)
    return <EquipmentOverviewSkeleton label={EQUIPMENT_LOADING} help />;
  if (shape.view === MODE.species) return <PokedexPageSkeleton label={t("loading.species")} />;
  return shape.group === GROUP.phase ? (
    <CarePhasesSkeleton label={t("loading.phases")} />
  ) : (
    <CollectionPageSkeleton label={t("loading.plants")} />
  );
}

/** The body of a mode while it loads, shown after the delay (DS-57). */
export function CollectionModeSkeleton({ shape }: { shape: CollectionShape }) {
  return (
    <DelayedSkeleton>
      <ModeSkeleton shape={shape} />
    </DelayedSkeleton>
  );
}

/** The body the start frame shows: that of the mode the address, the device and the switches give. */
export function CollectionStartBody({ search }: { search: string }) {
  return <CollectionModeSkeleton shape={useCollectionShape(search)} />;
}
