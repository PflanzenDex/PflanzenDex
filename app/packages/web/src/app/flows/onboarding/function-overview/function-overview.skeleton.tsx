import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The list of the functions while the unlocks load: four rows of a function each (US-ONB-06, DS-52, DS-53); shows after the delay (DS-57). */
export function FunctionOverviewSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack dense>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-control" />
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
