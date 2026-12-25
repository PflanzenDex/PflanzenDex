import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { EquipmentOverviewSkeleton } from "@/shared/patterns/skeletons/collection-mode-skeletons/collection-mode-skeletons";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * Placeholder with the layout of the equipment on a phone (DS-52, DS-53, US-QS-32, F-0113), the shape of the loaded page, so
 * the cold load does not shift. Without `page` it is the overview (`EquipmentOverviewSkeleton`, the source the start frame and
 * the route's fallback draw too). For the page of a device (`page="device"`) and of a topic (`page="part"`) it is a title line
 * and a short group of rows (US-EQU-01), for the page of the list (`page="list"`) the line of the list's heading or filter and
 * object rows: its header stands above the skeleton.
 */
export function EquipmentPageSkeleton(props: {
  label: string;
  page?: "device" | "list" | "part" | undefined;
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
  if (page === "device" || page === "part")
    return (
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-7 w-2/3" />
          <ul aria-hidden="true" className={GROUP}>
            {[0, 1, 2, 3].map((i) => (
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
  return <EquipmentOverviewSkeleton label={label} />;
}
