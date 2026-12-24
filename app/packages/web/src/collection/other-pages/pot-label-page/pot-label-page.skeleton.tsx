import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The plant of a pot label while it loads: the heading area, the photo, the name and the actions (US-BES-17, DS-52, DS-53); shows after the delay (DS-57). */
export function PotLabelSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-40 w-full rounded-card" />
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
          {["water", "fertilize", "measure"].map((action) => (
            <ControlRow key={action} stack>
              <Skeleton className="h-11 w-full sm:w-32" />
              <Skeleton className="h-5 w-1/2" />
            </ControlRow>
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
