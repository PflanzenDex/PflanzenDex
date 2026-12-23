import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The devices of a friend as two rows (US-SOZ, DS-52, DS-53); shows after the delay (DS-57). */
export function FriendEquipmentSkeleton({ label }: { label: string }) {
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
