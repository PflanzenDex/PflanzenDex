import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The drafts of the AI client's results as cards with their two buttons (US-KI-09, DS-52, DS-53); shows after the delay (DS-57). */
export function DraftsSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-24 w-full rounded-card" />
          <Skeleton className="h-24 w-full rounded-card" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
