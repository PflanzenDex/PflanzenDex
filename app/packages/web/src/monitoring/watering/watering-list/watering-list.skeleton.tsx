import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of the page "Gießen" on a phone: a group heading and three plant rows (56 px thumbnail, name and
 * meta line, the button), as `ObjectRow` draws them (US-MON-05, DS-52, DS-53). It shows after the delay (DS-57).
 */
export function WateringListSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="flex min-w-0 flex-col gap-2">
        <Skeleton className="h-5 w-32" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-2 rounded-card bg-card p-2">
            <Skeleton className="size-14 shrink-0 rounded-lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
            </div>
            <Skeleton className="h-11 w-20" />
          </div>
        ))}
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
