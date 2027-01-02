import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/*
 * The loading shapes of the modes of "Sammlung" (DS-52, DS-53, US-QS-32, SG-STATE-02, issue 2252): the one source of each
 * mode's picture. The start frame and the route's fallback draw them before the mode's code is there, and the mode's page
 * draws the same one while its data loads, so nothing changes its shape until the content arrives. The start frame loads
 * them as a chunk of their own, for the first load has no room for them; keep them light all the same, with no header, no
 * icon and no text table of their own (the caller gives the label).
 */

/**
 * The plants: the opener row "Lichtzonen" of the light zones (`GroupedRowSkeleton`, whose meta line is there because a filled
 * account is the one that reaches a list) above the list's heading and one column of object rows with the 56 px thumbnail
 * (the loaded list is one group of `ObjectRow`s, SG-LIST-03), with the gap of the loaded column between them.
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

/** The care phases: the switch button, a section title and two entries. */
export function CarePhasesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * The locations and light zones: the section of the zones and the one of the locations, each a heading and its group of rows
 * (side by side from `md`, as the loaded page has them), and the reference row below (issue 2252). The zones have the rows
 * of the four standard zones and the create row.
 */
export function LightPageSkeleton({ label }: { label: string }) {
  const wide = useIsMd();
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <PageSections>
        <PageSections side={wide}>
          <LightSectionSkeleton rows={5} />
          <LightSectionSkeleton rows={3} />
        </PageSections>
        <GroupedRowSkeleton plain />
      </PageSections>
    </SkeletonGroup>
  );
}

/** One section of that page: the line of its heading above its rows. */
function LightSectionSkeleton({ rows }: { rows: number }) {
  return (
    <div className="min-w-0 md:flex-1">
      <Stack dense>
        <SkeletonLine className="w-1/3 font-semibold" />
        <GroupedRowSkeleton rows={rows} />
      </Stack>
    </div>
  );
}

/**
 * The species: the two rows of the rank and of "Sammlerkarten", the row of search and "Filter", then the list's heading and
 * a page of object rows in one group, so nothing moves down when the rank arrives (issue 2252).
 */
export function PokedexPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack dense>
        <div data-skeleton="rank">
          <GroupedRowSkeleton rows={2} dense plain roomForMeta />
        </div>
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
 * The overview of the equipment (US-QS-32, F-0113): the grouped list of the seven one-line rows. A row is built as the loaded
 * row is: 12 px above and below a line of text, which the line of the skeleton takes at every text size, and the 2 px under the
 * name that the loaded row keeps for the hidden copy of its value. The first row says "Lädt …" after 1 s (`SkeletonLine`).
 * `help` keeps the room of the page's line of help above the list, for the callers that have no page above them: two lines on a
 * phone, one from `sm` (issue 2252). The page itself shows that line while it loads.
 */
export function EquipmentOverviewSkeleton({ label, help }: { label: string; help?: boolean }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        {help ? (
          <div className="text-sm">
            <SkeletonLine className="w-full" />
            <SkeletonLine className="w-1/2 sm:hidden" />
          </div>
        ) : null}
        <ul aria-hidden="true" className={GROUP}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <li key={i} className={HAIRLINE}>
              <div className="min-h-11 w-full min-w-0 px-4 py-3 text-base">
                <ControlRow nowrap>
                  <span className="flex min-w-0 flex-1 flex-col pb-1">
                    <SkeletonLine loadingLine={i === 0} className="w-1/2" />
                  </span>
                  <SkeletonLine className="ml-auto w-1/4 shrink-0" />
                </ControlRow>
              </div>
            </li>
          ))}
        </ul>
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * What the restock card shows while the wishlist loads: whether the function "discover" is on and the lines this device
 * showed this account the last time (`rememberedRestock`). The caller reads both, for a pattern knows no account (DS-02).
 */
type Restock = { discover: boolean; lines: readonly string[] | undefined };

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
 * The restock card of the loaded wishlist ("Nachschub", F-0162): its title, its lines of text and its action "Entdecken",
 * 48 px high, which goes while the function "discover" is off (US-ONB-09). The card has the lines that this device showed
 * this account the last time (issue 3139): each one wraps as the loaded line does at every width and no old number is seen
 * (P-08), and no card where there was none. With nothing kept (or before the account is known) it has two lines, the card of
 * several short zones.
 */
function NachschubSkeleton({ discover, lines }: Restock) {
  if (lines?.length === 0) return null;
  return (
    <div aria-hidden="true" className="rounded-card bg-card p-3 text-card-foreground">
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
        {discover ? <Skeleton className="h-12 w-full rounded-full sm:w-32" /> : null}
      </Stack>
    </div>
  );
}

/**
 * The wishlist (US-QS-32, F-0113): the restock card, which the page shows while a zone is below its buffer, then the group of
 * wish rows with the 56 px thumbnail under its heading with the count. Its height at 360 px is that of the loaded page with
 * two wishes.
 */
export function WishlistListSkeleton({ label, ...restock }: { label: string } & Restock) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <NachschubSkeleton {...restock} />
        <ObjectRowsSkeleton rows={2} heading />
      </Stack>
    </SkeletonGroup>
  );
}
