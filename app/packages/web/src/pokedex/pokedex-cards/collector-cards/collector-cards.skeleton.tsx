import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The sheet "Sammlerkarten" while the cards load (US-QS-32, SG-STATE-02, SG-PHOTO-01, DS-52, DS-57, F-0139): one card of the
 * shelf in the shape of a loaded card, with the 4:3 box of its photo reserved (SG-PHOTO-01), the badge, the name with the
 * Latin name, and the row of the two facts and "Mehr". It has the width of a card in the shelf (`CardRow`), so the card does
 * not change its size when the cards arrive. It shows at once (`skeletonAtOnce`), because the sheet is already open. The
 * chips of the facts take the widths of the loaded ones, so the row wraps where the loaded row wraps.
 */
export function CollectorCardsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0 overflow-hidden">
      <div
        aria-hidden="true"
        data-skeleton="card"
        className="grid w-[min(calc(100%-3rem),24rem)] min-w-0 grid-cols-1 content-start rounded-card bg-card p-3 shadow-elevation-1"
      >
        <Stack dense>
          <Skeleton data-skeleton="photo" className="aspect-[4/3] w-full rounded-tile" />
          <Skeleton className="h-6 w-48 max-w-full rounded-pill" />
          <div className="grid">
            <SkeletonLine loadingLine className="w-2/3 font-semibold" />
            <SkeletonLine className="w-1/2 text-sm" />
          </div>
          <ControlRow justify="split">
            <ControlRow>
              <Skeleton className="h-[1.625rem] w-36 max-w-full rounded-pill" />
              <Skeleton className="h-[1.625rem] w-[10.5rem] max-w-full rounded-pill" />
            </ControlRow>
            <Skeleton className="h-11 w-[3.625rem] rounded-full" />
          </ControlRow>
        </Stack>
      </div>
    </SkeletonGroup>
  );
}
