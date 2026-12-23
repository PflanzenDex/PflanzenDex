import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of the care phases on a phone: the switch button, a section title and two entries (DS-52, DS-53). */
export function CarePhasesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}
