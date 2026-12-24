import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The opener row "Lichtzonen" of the loaded page (`ZoneInsightRow`): one row of its own group, built as the loaded row is. The
 * title (16 px) and the meta line "Am leersten: Zone 4" (14 px) stand one over the other with the 2 px between them, 12 px
 * above and below, and the chevron's 16 px box ends the row. A filled account is the one that reaches a list, so the row has
 * its meta line: nothing moves when the plants arrive.
 */
function ZoneRowSkeleton() {
  return (
    <ul aria-hidden="true" className={GROUP}>
      <li>
        <div className="flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-3 text-base">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <SkeletonLine className="w-1/4" />
            <SkeletonLine className="w-1/2 text-sm" />
          </span>
          <Skeleton className="size-[16px] shrink-0 rounded-full" />
        </div>
      </li>
    </ul>
  );
}

/**
 * Placeholder with the layout of the plants on a phone (DS-52, DS-53, US-QS-19, US-QS-32, SG-STATE-02): the shape of the
 * loaded page, so the cold load does not shift. It is the opener row of the light zones above the list's heading and one
 * column of object rows with the 56 px thumbnail, the rows of the shared `ObjectRowsSkeleton` (the loaded list is one group of `ObjectRow`s, SG-LIST-03),
 * with the gap of the loaded column between them.
 */
export function CollectionPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label}>
      <Stack>
        <ZoneRowSkeleton />
        <ObjectRowsSkeleton rows={5} heading />
      </Stack>
    </SkeletonGroup>
  );
}
