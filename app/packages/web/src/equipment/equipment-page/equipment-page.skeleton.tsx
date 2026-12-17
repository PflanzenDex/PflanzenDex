import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";

/** The six parts of the overview, each one line of one grouped list (US-QS-32, FX-35 step 5): name and value, no thumbnail. */
const PARTS = [0, 1, 2, 3, 4, 5];

/**
 * Placeholder with the layout of the equipment on a phone (DS-52, DS-53, US-QS-32, F-0113), the shape of the loaded page, so
 * the cold load does not shift: the default button ("Gerät erfassen", 44 px high, the full width of the column, pill-shaped) and
 * the grouped list of the six one-line parts. A row is built as the loaded row is: 12 px above and below a line of text, which
 * the line of the skeleton takes at every text size, and the 2 px under the name that the loaded row keeps for the hidden copy of
 * its value. The first row says "Lädt …" after 1 s (`SkeletonLine`). The line of help above it is not drawn: the page shows it
 * while it loads. For the page of a device (`page`) it is a title line and a short group of facts (US-EQU-01).
 */
export function EquipmentPageSkeleton({ label, page }: { label: string; page?: boolean }) {
  if (page)
    return (
      <SkeletonGroup label={label} className="flex min-w-0 flex-col gap-3">
        <Skeleton className="h-7 w-2/3" />
        <ul aria-hidden="true" className={GROUP}>
          {PARTS.slice(0, 4).map((i) => (
            <li key={i} className="flex min-h-[50px] items-center gap-3 px-4 py-3">
              <Skeleton className="my-1 h-4 w-1/3" />
              <Skeleton className="ml-auto h-4 w-1/3" />
            </li>
          ))}
        </ul>
      </SkeletonGroup>
    );
  return (
    <SkeletonGroup label={label} className="flex min-w-0 flex-col gap-3">
      <Skeleton className="h-11 w-full rounded-full" />
      <ul aria-hidden="true" className={GROUP}>
        {PARTS.map((i) => (
          <li key={i} className={HAIRLINE}>
            <div className="flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-3 text-base">
              <span className="flex min-w-0 flex-1 flex-col pb-0.5">
                <SkeletonLine loadingLine={i === 0} className="w-1/2" />
              </span>
              <SkeletonLine className="ml-auto w-1/4 shrink-0" />
            </div>
          </li>
        ))}
      </ul>
    </SkeletonGroup>
  );
}
