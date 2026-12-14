import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";

/**
 * Placeholder with the layout of the wishlist on a phone: a page of wish rows in one group, the shape of the loaded list
 * (DS-52, DS-53, US-QS-32 FX-35 step 5), so the cold load does not shift. For the page of a wish or a list of the bought
 * wishes (`page`) it is a title line, a short group of facts and the two actions.
 */
export function WishlistPageSkeleton({ label, page }: { label: string; page?: boolean }) {
  return (
    <SkeletonGroup label={label} className="flex min-w-0 flex-col gap-3">
      {page ? (
        <>
          <Skeleton className="h-7 w-2/3" />
          <ObjectRowsSkeleton rows={3} />
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-11 w-28 rounded-full" />
            <Skeleton className="h-11 w-40 rounded-full" />
          </div>
        </>
      ) : (
        <ObjectRowsSkeleton rows={4} />
      )}
    </SkeletonGroup>
  );
}
