import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The box of a collector card: the photo in its 4:3 room, the number badge, the two names and the two facts. */
function PictureCard() {
  return (
    <div data-skeleton="card" className="rounded-card bg-card p-3">
      <Stack dense>
        <Skeleton data-skeleton="photo" className="aspect-[4/3] w-full rounded-tile" />
        <Skeleton className="h-5 w-40 rounded-full" />
        <TextPair>
          <SkeletonLine loadingLine className="w-2/3 font-semibold" />
          <SkeletonLine className="w-1/2 text-sm" />
        </TextPair>
        <ControlRow>
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </ControlRow>
      </Stack>
    </div>
  );
}

/** One section of the details that reads as text: its heading and two lines. */
function TextSection() {
  return (
    <TextPair>
      <SkeletonLine className="w-1/3 font-semibold" />
      <SkeletonLine className="w-full text-sm" />
      <SkeletonLine className="w-3/4 text-sm" />
    </TextPair>
  );
}

/**
 * The page of the details of a card while its card loads (US-QS-14, DS-52, DS-53, issue 1697). With `picture` it is the
 * collector card and what stands under it: the card box, the description and the group of facts. Without it the details of a
 * match card or a suggestion: the scientific name and the sections. It shows at once (`skeletonAtOnce`), because the page is
 * already open.
 */
export function CardPageSkeleton(props: { label: string; picture: boolean }) {
  return (
    <SkeletonGroup label={props.label} className="min-w-0">
      <PageSections>
        {props.picture ? <PictureCard /> : <SkeletonLine loadingLine className="w-1/2" />}
        <TextSection />
        {props.picture ? (
          <TextPair>
            <SkeletonLine className="w-1/3 font-semibold" />
            <GroupedRowSkeleton rows={3} />
          </TextPair>
        ) : (
          <TextSection />
        )}
        <TextSection />
      </PageSections>
    </SkeletonGroup>
  );
}
