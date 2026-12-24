import {
  CarePhasesSkeleton,
  CollectionPageSkeleton,
  EquipmentOverviewSkeleton,
  LightPageSkeleton,
  PokedexPageSkeleton,
  WishlistListSkeleton,
} from "@/shared/patterns/skeletons/collection-mode-skeletons/collection-mode-skeletons";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton } from "@/shared/ui/skeleton";
import type { CollectionShape } from "../collection-mode";
import table from "../collection-area.de.json";

/*
 * The loading picture of "Sammlung" below its title (SG-STATE-02, issue 2252). The start frame, the route's fallback and the
 * area's own waiting draw these parts, so each mode has one skeleton. The start chunk carries this file: it imports no
 * header, no link and no module barrel.
 */

const t = texts(table);

/** The modes and arrangements the shape compares, as values (FR-QG-12), the same names as the area's wiring uses. */
const MODE = {
  plants: "plants",
  species: "species",
  wishlist: "wishlist",
  equipment: "equipment",
} as const;
const GROUP = { phase: "phase" } as const;

/** The title of the plants' management of locations and the name of its way back (US-LIC). */
export const MANAGE_TITLE = t("manage.title");
export const MANAGE_BACK = t("manage.back");
/** The name of the destination, the large title of its start page (US-QS-32). */
export const COLLECTION_TITLE = t("title");

/** The skeleton of the mode the shape names, with the mode's own layout (DS-52, DS-53, issue 1727). */
function ModeSkeleton({ shape }: { shape: CollectionShape }) {
  if (shape.managing) return <LightPageSkeleton label={t("loading.light")} />;
  if (shape.view === MODE.wishlist) return <WishlistListSkeleton label={t("loading.wishlist")} />;
  if (shape.view === MODE.equipment)
    return <EquipmentOverviewSkeleton label={t("loading.equipment")} help />;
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

/**
 * A block of the header: its box keeps the size of the loaded header from the first frame (DS-52), and the block itself
 * shows only after the delay (DS-57), so a fast load draws nothing.
 */
function HeaderBlock({ className }: { className: string }) {
  return (
    <div className={className}>
      <DelayedSkeleton>
        <Skeleton className="h-full w-full rounded-full" />
      </DelayedSkeleton>
    </div>
  );
}

/**
 * The room of "+", the last action of the header (SG-HEAD-05, US-QS-32): 44 px, painted 36 px in the top bar. The menu
 * ("Ansicht", "Mehr") comes with the content, left of "+", so nothing in the bar moves.
 */
export function AddRoom() {
  return <HeaderBlock className="size-11 shrink-0 page-bar:py-1" />;
}

/**
 * The room of the way back of the management of locations: the chevron, from 368 px on with the parent's title beside it
 * ("Sammlung", SG-HEAD-04), as the loaded bar has room for both there (measured at 100 % text).
 */
export function BackRoom() {
  return <HeaderBlock className="h-11 w-11 shrink-0 min-[23rem]:w-[127px]" />;
}

/** Below the title of a list page: the room of the switch of the four modes, then the body of the mode (`SammlungHeader`). */
export function CollectionBody({ shape }: { shape: CollectionShape }) {
  return (
    <Stack dense fill>
      <HeaderBlock className="h-[52px] w-full" />
      <CollectionModeSkeleton shape={shape} />
    </Stack>
  );
}
