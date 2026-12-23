import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of two history entries on a phone (DS-52, DS-53). */
export function TreatmentHistorySkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}
