import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of the page on a phone: heading, zone cards, a form and the reference sections below (DS-52, DS-53). */
export function LightPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-8 w-2/3 max-w-xs" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-12 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}
