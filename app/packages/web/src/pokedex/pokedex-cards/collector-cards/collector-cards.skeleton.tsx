import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { GALLERY_LIST, GALLERY_TILE } from "@/shared/patterns/layout/columns/gallery-classes";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

/** Tiles enough to fill the first screen of a phone. */
const TILES = 12;

/**
 * The page "Sammlerkarten" while the cards load (US-QS-32, SG-STATE-02, SG-PHOTO-01, DS-52, DS-57): the grid with tiles in
 * the shape of the loaded ones, the 4:3 box of the photo reserved, the number and the two names, so nothing moves when the cards
 * arrive. It shows at once (`skeletonAtOnce`), because the page is already open.
 */
export function CollectorCardsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <div aria-hidden="true" className={GALLERY_LIST}>
        {Array.from({ length: TILES }, (_, i) => (
          <div key={i} data-skeleton="card" className={GALLERY_TILE}>
            <Stack dense>
              <Skeleton data-skeleton="photo" className="aspect-[4/3] w-full rounded-tile" />
              <TextPair>
                <SkeletonLine loadingLine={i === 0} className="w-3/4 text-sm" />
                <SkeletonLine className="w-full text-sm font-semibold" />
                <SkeletonLine className="w-2/3 text-sm" />
              </TextPair>
            </Stack>
          </div>
        ))}
      </div>
    </SkeletonGroup>
  );
}
