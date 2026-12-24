import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The plants to choose from as one group of rows (US-BES-17, DS-52, DS-53); shows after the delay (DS-57). */
export function PrintLabelsSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-h-0 min-w-0 flex-1">
        <Skeleton className="h-48 w-full rounded-card" />
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
