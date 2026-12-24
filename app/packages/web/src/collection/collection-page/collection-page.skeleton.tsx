import { SkeletonGroup } from "@/shared/ui/skeleton";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * Placeholder with the layout of the plants on a phone (DS-52, DS-53, US-QS-19, US-QS-32, SG-STATE-02): the shape of the
 * loaded page, so the cold load does not shift. It is the opener row "Lichtzonen" of the light zones (`GroupedRowSkeleton`,
 * whose meta line is there because a filled account is the one that reaches a list) above the list's heading and one column of
 * object rows with the 56 px thumbnail, the rows of the shared `ObjectRowsSkeleton` (the loaded list is one group of
 * `ObjectRow`s, SG-LIST-03), with the gap of the loaded column between them.
 */
export function CollectionPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label}>
      <Stack>
        <GroupedRowSkeleton />
        <ObjectRowsSkeleton rows={5} heading />
      </Stack>
    </SkeletonGroup>
  );
}
