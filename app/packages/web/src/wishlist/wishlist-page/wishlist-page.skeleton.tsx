import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";

/** The restock card of the loaded page ("Nachschub", F-0162): its title, two lines of text and its two actions, 48 px each. */
function NachschubSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-2 rounded-card bg-card p-4 text-card-foreground">
      <SkeletonLine loadingLine className="w-1/3 font-semibold" />
      <div className="grid">
        <SkeletonLine className="w-full" />
        <SkeletonLine className="w-2/3" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-12 w-full rounded-full sm:w-40" />
        <Skeleton className="h-12 w-full rounded-full sm:w-32" />
      </div>
    </div>
  );
}

/**
 * Placeholder with the layout of the wishlist on a phone (DS-52, DS-53, US-QS-32, F-0113), the sections of the loaded page, so
 * the cold load does not shift: the restock card, which the page shows while a zone is below its buffer, then the group of wish
 * rows with the 56 px thumbnail. Its height at 360 px is that of the loaded page with two wishes. For the page of a wish or a
 * list of the bought wishes (`page`) it is a title line, a short group of facts and the two actions.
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
        <>
          <NachschubSkeleton />
          <ObjectRowsSkeleton rows={2} />
        </>
      )}
    </SkeletonGroup>
  );
}
