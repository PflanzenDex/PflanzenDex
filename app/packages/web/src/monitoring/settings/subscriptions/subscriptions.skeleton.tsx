import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The registered browsers as two rows, each with its way to remove it (US-MON-08, DS-52, DS-53); shows after the delay (DS-57). */
export function SubscriptionsSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack dense>
          <Skeleton className="h-16 w-full rounded-control" />
          <Skeleton className="h-16 w-full rounded-control" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
