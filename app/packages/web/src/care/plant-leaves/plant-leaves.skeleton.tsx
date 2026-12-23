import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The leaf log: the count line and three leaves, each a row (US-WAC-07, DS-52, DS-53); shows after the delay (DS-57). */
export function LeafLogSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-5 w-1/2" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-control" />
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
