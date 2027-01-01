import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * The page "Lichtzonen" while it loads (US-QS-32, SG-STATE-02, DS-52, DS-57): the hint with its next action, the rows of the
 * zones and the row to manage them, the shape of the loaded page.
 */
export function ZonesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <PageSections>
        <TextPair>
          <SkeletonLine loadingLine className="w-full" />
          <SkeletonLine className="w-2/3" />
        </TextPair>
        <GroupedRowSkeleton rows={3} bar />
        <GroupedRowSkeleton plain />
      </PageSections>
    </SkeletonGroup>
  );
}
