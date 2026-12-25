import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { useAccountId, useFeature } from "@/shared/data";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { WishlistListSkeleton } from "@/shared/patterns/skeletons/collection-mode-skeletons/collection-mode-skeletons";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { rememberedRestock } from "@/shared/platform/browser/restock-lines/restock-lines";

/**
 * Placeholder with the layout of the wishlist on a phone (DS-52, DS-53, US-QS-32, F-0113), the sections of the loaded page, so
 * the cold load does not shift. The list is `WishlistListSkeleton`, the source the start frame and the route's fallback draw
 * too. For the page of a wish or a list of the bought wishes (`page`) it is a title line, a short group of facts and the two
 * actions.
 */
export function WishlistPageSkeleton({ label, page }: { label: string; page?: boolean }) {
  const discover = useFeature("discover");
  const lines = rememberedRestock(useAccountId());
  if (!page) return <WishlistListSkeleton label={label} discover={discover} lines={lines} />;
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-7 w-2/3" />
        <ObjectRowsSkeleton rows={3} />
        <ControlRow>
          <Skeleton className="h-11 w-28 rounded-full" />
          <Skeleton className="h-11 w-40 rounded-full" />
        </ControlRow>
      </Stack>
    </SkeletonGroup>
  );
}
