import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";

/**
 * The page "Verlauf" of a plant while it loads (SG-STATE-02, US-QS-32): the shape of the loaded page, the growth line, the box
 * of the curve and two rows of readings, so nothing moves when the readings arrive. One status with the caller's label, read
 * out once (DS-56); it shows after the delay (DS-57).
 */
export function PlantGrowthPageSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-44 w-full max-w-xl rounded-lg" />
          <ObjectRowsSkeleton rows={2} />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
