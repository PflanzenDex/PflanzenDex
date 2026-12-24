import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The connected clients as cards: name, rights and the buttons of each (US-KI-07, DS-52, DS-53); shows after the delay (DS-57). */
export function ClientsSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-28 w-full rounded-card" />
          <Skeleton className="h-28 w-full rounded-card" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
