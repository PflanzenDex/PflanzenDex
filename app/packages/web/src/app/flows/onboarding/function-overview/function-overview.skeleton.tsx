import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";

/** The list of the functions while the unlocks load: one group of four rows of a function each (US-ONB-06, DS-52, DS-53); shows after the delay (DS-57). */
export function FunctionOverviewSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <GroupedRowSkeleton rows={4} body />
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
