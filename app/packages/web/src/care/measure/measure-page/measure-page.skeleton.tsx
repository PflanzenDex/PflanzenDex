import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of the measure page on a phone: the three header lines, the form and the course (DS-52, DS-53). */
export function MeasurePageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0 max-w-xl">
      <Stack>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-16 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}
