import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The swap history as three rows (US-SOZ-09, DS-52, DS-53); shows after the delay (DS-57). */
export function SwapHistorySkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Stack dense fill>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-control" />
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
