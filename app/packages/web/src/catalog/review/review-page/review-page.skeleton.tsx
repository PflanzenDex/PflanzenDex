import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** Placeholder with the layout of the Prüfliste on a phone: the choice, the summary line and four rows (DS-52, DS-53). */
export function ReviewPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-11 w-full rounded-pill" />
        <Skeleton className="h-5 w-3/4" />
        <ObjectRowsSkeleton rows={4} />
      </Stack>
    </SkeletonGroup>
  );
}
