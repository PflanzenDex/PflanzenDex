import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

/**
 * The page "Meilensteine" while it loads (US-QS-32, US-QS-14, SG-STATE-02, DS-52, DS-57, F-0139): the heading "Offen" and
 * two open milestones, each with its name, count, bar, what is still missing and the row of one missing species, the shape
 * the loaded page starts with. The count of rows is a plausible fixed one: it is known with the tree only (P-08).
 */
export function MilestonesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <SkeletonLine loadingLine className="w-1/4 text-base font-semibold" />
        <Stack>
          {[0, 1].map((milestone) => (
            <Stack dense key={milestone}>
              <TextPair>
                <SkeletonLine className="w-2/3 text-base font-semibold" />
                <SkeletonLine className="w-1/4 text-sm" />
                <Skeleton data-skeleton="bar" className="h-2 w-full" />
                <SkeletonLine className="w-1/4 text-sm" />
              </TextPair>
              <GroupedRowSkeleton plain />
            </Stack>
          ))}
        </Stack>
      </Stack>
    </SkeletonGroup>
  );
}
