import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of the species comparison on a phone: title, intro and three row cards (DS-52, DS-53). */
export function DifficultyPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-10 w-full" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44 w-full rounded-lg" />
        ))}
      </Stack>
    </SkeletonGroup>
  );
}
