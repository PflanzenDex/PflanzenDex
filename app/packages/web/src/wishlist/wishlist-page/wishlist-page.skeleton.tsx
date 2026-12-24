import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { useAccountId, useFeature } from "@/shared/data";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { rememberedRestock } from "@/shared/platform/browser/restock-lines/restock-lines";

/** One kept line of the restock card: the real text takes its room, unseen, and the bar lies over it (issue 3139). */
function KeptLine({ text }: { text: string }) {
  return (
    <div className="relative">
      <p className="invisible">{text}</p>
      <Skeleton className="absolute inset-x-0 inset-y-[0.15lh]" />
    </div>
  );
}

/**
 * The restock card of the loaded page ("Nachschub", F-0162): its title, its lines of text and its row of actions, 48 px
 * high. The second action is "Entdecken", which goes while the function "discover" is off (US-ONB-09); the height of the
 * card is the same either way. The card has the lines that this device showed this account the last time (issue 3139):
 * each one wraps as the loaded line does at every width and no old number is seen (P-08), and no card where there was
 * none. With nothing kept it has two lines, the card of several short zones.
 */
function NachschubSkeleton() {
  const discover = useFeature("discover");
  const lines = rememberedRestock(useAccountId());
  if (lines?.length === 0) return null;
  return (
    <div aria-hidden="true" className="rounded-card bg-card p-4 text-card-foreground">
      <Stack dense>
        <SkeletonLine loadingLine className="w-1/3 font-semibold" />
        {lines ? (
          lines.map((line) => <KeptLine key={line} text={line} />)
        ) : (
          <div className="grid">
            <SkeletonLine className="w-full" />
            <SkeletonLine className="w-2/3" />
          </div>
        )}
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
