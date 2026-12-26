import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The log as three short entries of one line each (US-KI-10, DS-52, DS-53); shows after the delay (DS-57). */
export function LogSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack dense>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
