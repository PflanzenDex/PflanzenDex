import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";

/** The bar of a rank card: the box of the loaded `h-2` bar, empty (P-08: no value in a placeholder). */
function BarSkeleton() {
  return <Skeleton className="h-2 w-full rounded" />;
}

/**
 * The page "Fortschritt" while the tree loads (US-QS-32, SG-STATE-02, DS-52, F-0139): the rank card with its rank line, the
 * count, the bar, the next rank and the orders, the row of the milestones and, when species do not count yet, the section
 * of those. It has the shape of the loaded page, so nothing above moves when the tree arrives, and it shows at once
 * (`skeletonAtOnce`). The row is no link yet: it appears together with the rank card (SG-FEED-05).
 */
export function ProgressSkeleton({ label, uncounted }: { label: string; uncounted: number }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <PageSections>
        <div aria-hidden="true" data-skeleton="rank-card" className="rounded-lg border p-3">
          <TextPair>
            <SkeletonLine loadingLine className="w-1/3 text-base font-semibold" />
            <SkeletonLine className="w-2/3" />
            <BarSkeleton />
            <SkeletonLine className="w-1/2" />
            <SkeletonLine className="w-3/5" />
          </TextPair>
        </div>
        <GroupedRowSkeleton plain />
        {uncounted > 0 ? <ObjectRowsSkeleton rows={Math.min(uncounted, 3)} heading /> : null}
      </PageSections>
    </SkeletonGroup>
  );
}
