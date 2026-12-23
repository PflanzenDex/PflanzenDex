import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of the planning form on a phone: specimen choice, three fields and the button (DS-52, DS-53). */
export function TreatmentFormSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0 max-w-xl">
      <Stack>
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-12 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}
