import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * The choice of a counter-offer while my plants load (US-QS-14, DS-52, DS-53, issue 1697), in the shape of the form: the
 * hint, the field of the plant with its name, the note under it, the text field and the two buttons.
 */
export function CounterSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <SkeletonLine className="w-3/4 text-sm" />
        <SkeletonLine className="w-1/2 text-sm" />
        <Skeleton data-skeleton="field" className="h-11 w-full" />
        <SkeletonLine className="w-full text-sm" />
        <Skeleton className="h-16 w-full" />
        <ControlRow>
          <Skeleton data-skeleton="action" className="h-11 w-40 rounded-pill" />
          <Skeleton data-skeleton="action" className="h-11 w-28 rounded-pill" />
        </ControlRow>
      </Stack>
    </SkeletonGroup>
  );
}
