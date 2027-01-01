import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * The body of a page of one entry of the exchange while it loads (US-QS-14, DS-52, DS-53, issue 1697): the state badge, the
 * line of kind and mode, the lines of the facts and the step of the page, as my offer, the offer of a friend and a request
 * stand. It shows at once (`skeletonAtOnce`), because the page is already open.
 */
export function EntryPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <Skeleton data-skeleton="badge" className="h-5 w-24 rounded-full" />
        <SkeletonLine loadingLine className="w-1/2 text-sm" />
        <SkeletonLine className="w-3/4 text-sm" />
        <SkeletonLine className="w-2/3 text-sm" />
        <Skeleton data-skeleton="action" className="h-11 w-48 rounded-pill" />
      </Stack>
    </SkeletonGroup>
  );
}
