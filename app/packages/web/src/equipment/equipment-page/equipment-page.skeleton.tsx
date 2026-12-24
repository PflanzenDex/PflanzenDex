import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/** The six parts of the overview, each one line of one grouped list (US-QS-32, FX-35 step 5): name and value, no thumbnail. */
const PARTS = [0, 1, 2, 3, 4, 5];

/**
 * Placeholder with the layout of the equipment on a phone (DS-52, DS-53, US-QS-32, F-0113), the shape of the loaded page, so
 * the cold load does not shift: the default button ("Gerät erfassen", 44 px high, the full width of the column, pill-shaped) and
 * the grouped list of the six one-line parts. A row is built as the loaded row is: 12 px above and below a line of text, which
 * the line of the skeleton takes at every text size, and the 2 px under the name that the loaded row keeps for the hidden copy of
 * its value. The first row says "Lädt …" after 1 s (`SkeletonLine`). The line of help above it is not drawn: the page shows it
 * while it loads. For the page of a device (`page="device"`) it is a title line and a short group of facts (US-EQU-01), for
 * the page of the list (`page="list"`) a title line and object rows.
 */
export function EquipmentPageSkeleton(props: {
  label: string;
  page?: "device" | "list" | undefined;
}) {
  const { label, page } = props;
  if (page === "list")
    return (
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-7 w-2/3" />
          <ObjectRowsSkeleton rows={5} />
        </Stack>
      </SkeletonGroup>
    );
  if (page === "device")
    return (
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-7 w-2/3" />
          <ul aria-hidden="true" className={GROUP}>
            {PARTS.slice(0, 4).map((i) => (
              <li key={i} className="flex min-h-[50px] flex-col justify-center px-4 py-3">
                <ControlRow nowrap justify="split">
                  <SkeletonLine className="w-1/3" />
                  <SkeletonLine className="w-1/3" />
                </ControlRow>
              </li>
            ))}
          </ul>
        </Stack>
      </SkeletonGroup>
    );
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-11 w-full rounded-full" />
        <ul aria-hidden="true" className={GROUP}>
          {PARTS.map((i) => (
            <li key={i} className={HAIRLINE}>
              <div className="min-h-11 w-full min-w-0 px-4 py-3 text-base">
                <ControlRow nowrap>
                  <span className="flex min-w-0 flex-1 flex-col pb-0.5">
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
