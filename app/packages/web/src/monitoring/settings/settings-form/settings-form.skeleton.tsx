import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** A reminder form: three labelled fields and the save button (US-MON-08, DS-52, DS-53); shows after the delay (DS-57). */
export function SettingsFormSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          {[0, 1, 2].map((i) => (
            <Stack key={i} dense>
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
