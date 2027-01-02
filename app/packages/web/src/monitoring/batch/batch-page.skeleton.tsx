import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * "Mehrere eintragen" while its plants load (US-BES-20, DS-52, DS-53): the intro (two lines on a phone), the choice of the
 * event, the preselection with its label, the button with its hint, "Alle auswählen" and a fixed plausible four plants as
 * rows. Shows after the delay (DS-57), at once inside a skeleton that is due.
 */
export function BatchPageSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <div>
            <SkeletonLine loadingLine className="w-full text-sm" />
            <SkeletonLine className="w-2/3 text-sm sm:hidden" />
          </div>
          <Skeleton data-skeleton="field" className="h-11 w-full rounded-control" />
          <Stack dense>
            <SkeletonLine className="w-20 font-semibold" />
            <Skeleton data-skeleton="field" className="h-11 w-full rounded-control" />
          </Stack>
          <Stack dense>
            <Skeleton data-skeleton="action" className="h-12 w-full rounded-pill" />
            <SkeletonLine className="w-3/4 text-sm" />
          </Stack>
          <GroupedRowSkeleton plain />
          <GroupedRowSkeleton rows={4} lines={2} />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
