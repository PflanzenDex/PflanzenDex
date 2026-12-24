import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { useFeature } from "@/shared/data";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The restock card of the loaded page ("Nachschub", F-0162): its title, two lines of text and its row of actions, 48 px
 * high. The second action is "Entdecken", which goes while the function "discover" is off (US-ONB-09); the height of the
 * card is the same either way (issue 3139). Two lines of text is the card of several short zones; with one short zone it
 * has one line, which the loading picture cannot know before the list arrives.
 */
function NachschubSkeleton() {
  const discover = useFeature("discover");
  return (
    <div aria-hidden="true" className="rounded-card bg-card p-4 text-card-foreground">
      <Stack dense>
        <SkeletonLine loadingLine className="w-1/3 font-semibold" />
        <div className="grid">
          <SkeletonLine className="w-full" />
          <SkeletonLine className="w-2/3" />
        </div>
        <ControlRow>
          <Skeleton className="h-12 grow rounded-full sm:w-40 sm:grow-0" />
          {discover ? <Skeleton className="h-12 w-28 rounded-full sm:w-32" /> : null}
        </ControlRow>
      </Stack>
    </div>
  );
}

/**
 * Placeholder with the layout of the wishlist on a phone (DS-52, DS-53, US-QS-32, F-0113), the sections of the loaded page, so
 * the cold load does not shift: the restock card, which the page shows while a zone is below its buffer, then the group of wish
 * rows with the 56 px thumbnail under its heading with the count. Its height at 360 px is that of the loaded page with two wishes. For the page of a wish or a
 * list of the bought wishes (`page`) it is a title line, a short group of facts and the two actions.
 */
export function WishlistPageSkeleton({ label, page }: { label: string; page?: boolean }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        {page ? (
          <>
            <Skeleton className="h-7 w-2/3" />
            <ObjectRowsSkeleton rows={3} />
            <ControlRow>
              <Skeleton className="h-11 w-28 rounded-full" />
              <Skeleton className="h-11 w-40 rounded-full" />
            </ControlRow>
          </>
        ) : (
          <>
            <NachschubSkeleton />
            <ObjectRowsSkeleton rows={2} heading />
          </>
        )}
      </Stack>
    </SkeletonGroup>
  );
}
