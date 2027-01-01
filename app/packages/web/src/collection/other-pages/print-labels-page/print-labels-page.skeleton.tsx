import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { PrintLabelSkeleton } from "@/shared/patterns/display/print-label/print-label";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * The choice of the plants to print while it loads (US-BES-17, DS-52, DS-53): the intro (three lines on a phone, two from
 * `sm`), the choice of the format, the sample label with its caption, "Alle auswählen", a fixed plausible four plants as rows and the
 * print button. Shows after the delay (DS-57), at once inside a skeleton that is due.
 */
export function PrintLabelsSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-h-0 min-w-0 flex-1">
        <Stack>
          <div>
            <SkeletonLine loadingLine className="w-full text-sm" />
            <SkeletonLine className="w-full text-sm" />
            <SkeletonLine className="w-2/3 text-sm sm:hidden" />
          </div>
          <Stack dense>
            <SkeletonLine className="w-24 font-semibold" />
            <Skeleton data-skeleton="field" className="h-11 w-full rounded-control" />
          </Stack>
          <TextPair>
            <SkeletonLine className="w-28 text-sm" />
            <PrintLabelSkeleton />
          </TextPair>
          <GroupedRowSkeleton plain />
          <GroupedRowSkeleton rows={4} lines={2} />
          <Skeleton data-skeleton="action" className="h-12 w-full rounded-pill" />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
