import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The function of a locked page while it loads, below the title of the frame: the purpose and the unlock button (US-ONB-05, DS-52, DS-53); shows after the delay (DS-57). */
export function UnlockSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack state align="center">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-11 w-48" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
