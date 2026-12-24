import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

/**
 * Placeholder with the layout of the species page on a phone: the row of search and "Filter", then the list's heading and a
 * page of object rows in one group, the shape of the loaded page (DS-52, DS-53, US-QS-32 FX-35 step 5), so the cold load
 * does not shift.
 */
export function PokedexPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <ControlRow nowrap align="bottom">
          <Skeleton className="h-11 min-w-0 flex-1" />
          <Skeleton className="h-11 w-24 shrink-0 rounded-full" />
        </ControlRow>
        <ObjectRowsSkeleton rows={4} heading />
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * The bar of a rank card or a milestone entry: the box of the loaded `h-2` bar, empty (P-08: no value in a placeholder).
 */
function BarSkeleton() {
  return <Skeleton className="h-2 w-full rounded" />;
}

/**
 * The sheet "Fortschritt" while the tree loads (US-QS-32, SG-STATE-02, DS-52, DS-57, F-0139): the rank card with its rank
 * line, the count, the bar, the next rank and the orders, then one block for each entry that the loaded sheet shows
 * ("Meilensteine ansehen", "Sammlerkarten ansehen" and, when species do not count yet, "Noch nicht gezählt"). It has the
 * size of the loaded sheet, so the title does not move when the tree arrives, and it shows at once, because the sheet is
 * already open (`skeletonAtOnce`). The entries are no buttons yet: they all appear together with the rank card (SG-FEED-05).
 */
export function ProgressSkeleton({ label, openers }: { label: string; openers: number }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <div aria-hidden="true" data-skeleton="rank-card" className="rounded-lg border p-3">
          <TextPair>
            <SkeletonLine loadingLine className="w-1/3 text-base font-semibold" />
            <SkeletonLine className="w-2/3" />
            <BarSkeleton />
            <SkeletonLine className="w-1/2" />
            <SkeletonLine className="w-3/5" />
          </TextPair>
        </div>
        {Array.from({ length: openers }, (_, i) => (
          <Skeleton key={i} data-skeleton="opener" className="h-11 w-full rounded-full" />
        ))}
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * The sheet "Meilensteine" while the tree loads (US-QS-32, SG-STATE-02, DS-52, DS-57, F-0139): two open entries with their
 * name, bar and a text of two lines, as the loaded list starts. It shows at once (`skeletonAtOnce`).
 */
export function MilestonesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        {[0, 1].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            data-skeleton="milestone"
            className="rounded-lg border p-3"
          >
            <TextPair>
              <SkeletonLine loadingLine={i === 0} className="w-2/3 font-semibold" />
              <BarSkeleton />
              <SkeletonLine className="w-full" />
              <SkeletonLine className="w-1/2" />
            </TextPair>
          </div>
        ))}
      </Stack>
    </SkeletonGroup>
  );
}
