import { SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The page "Meilensteine" while it loads (US-QS-32, SG-STATE-02, DS-52, DS-57, F-0139): the heading "Offen", the name and
 * count of one milestone and the rows of its missing species, the shape the loaded page starts with.
 */
export function MilestonesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <SkeletonLine loadingLine className="w-1/4 text-base font-semibold" />
        <SkeletonLine className="w-2/3 text-base font-semibold" />
        <SkeletonLine className="w-1/3" />
        <ObjectRowsSkeleton rows={3} />
      </Stack>
    </SkeletonGroup>
  );
}
