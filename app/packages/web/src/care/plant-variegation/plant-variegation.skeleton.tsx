import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The history of a variegated plant: the button and two events (US-VAR-07, DS-52, DS-53); shows after the delay (DS-57). */
export function VariegationSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-12 w-full rounded-control" />
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-control" />
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
