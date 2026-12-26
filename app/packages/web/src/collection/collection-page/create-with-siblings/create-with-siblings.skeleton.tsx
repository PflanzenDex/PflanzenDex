import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The create form of a species while its other plants are read: the fields and the button (US-BES-03, DS-52, DS-53); shows after the delay (DS-57). */
export function CreateFormSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label}>
        <Stack>
          {[0, 1, 2].map((i) => (
            <Stack dense key={i}>
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-12 w-full" />
            </Stack>
          ))}
          <Skeleton className="h-12 w-40" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
