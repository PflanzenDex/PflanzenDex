import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";

/**
 * Placeholder with the layout of the species catalog on a phone (US-BES-01, DS-52, DS-53, issue 2252): the line of the
 * section's name and "propose", the search field, the two quick filters, then object rows as the hit list has them. So
 * nothing moves down when the hits arrive. It shows after the delay (DS-57).
 */
export function SpeciesPageSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <ControlRow justify="split">
            <Skeleton className="h-11 w-20" />
            <Skeleton className="h-11 w-40 rounded-full" />
          </ControlRow>
          <Skeleton className="h-11 w-full rounded-control" />
          <ControlRow>
            <Skeleton className="h-11 w-20 rounded-full" />
            <Skeleton className="h-11 w-48 rounded-full" />
          </ControlRow>
          <ObjectRowsSkeleton rows={3} />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
