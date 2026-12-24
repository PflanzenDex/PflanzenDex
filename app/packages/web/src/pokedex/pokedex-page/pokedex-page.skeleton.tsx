import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

/** The bar of a rank card: the box of the loaded `h-2` bar, empty (P-08: no value in a placeholder). */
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
