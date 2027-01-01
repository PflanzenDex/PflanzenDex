import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  OBJECT_ACTION_BOX,
  OBJECT_BOX,
  OBJECT_GROUP,
  OBJECT_TEXT_BOX,
} from "../grouped-list/group-classes";

/** The thumbnail, title line and meta line of one row. */
function RowText() {
  return (
    <>
      <Skeleton className="size-[56px] shrink-0 rounded-lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <Skeleton className="my-1 h-4 w-3/5" />
        <Skeleton className="h-5 w-2/5" />
      </span>
    </>
  );
}

/**
 * The rows of an object list while it loads (SG-STATE-02, US-QS-32, FX-35 step 5): one group of rows with the 56 px
 * thumbnail box and the title and meta line of an `ObjectRow`, so the loaded list takes the same height and nothing
 * shifts. Decorative and hidden from assistive technology: the page's own status says that it loads. No number in it (P-08).
 * `heading` adds the line of the heading above the group, as the loaded `GroupedList` with a sticky label has it, so the
 * rows stand still when the heading with the count arrives (US-QS-32). `action` is for rows with an action beside them
 * (the watering list): the row has the boxes of the loaded `ObjectRow`, so where the action moves below the text on a
 * narrow screen, the skeleton's does too (US-QS-14).
 */
export function ObjectRowsSkeleton(props: { rows: number; heading?: boolean; action?: boolean }) {
  const { rows, heading = false, action = false } = props;
  const list = (
    <ul aria-hidden="true" className={OBJECT_GROUP}>
      {Array.from({ length: rows }, (_, i) =>
        action ? (
          <li key={i}>
            <div className={OBJECT_BOX}>
              <div className={OBJECT_TEXT_BOX}>
                <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2">
                  <RowText />
                </div>
              </div>
              <div className={OBJECT_ACTION_BOX}>
                <Skeleton className="h-11 w-36" />
              </div>
            </div>
          </li>
        ) : (
          <li key={i} className="flex min-w-0 items-center gap-2 px-2 py-2">
            <RowText />
          </li>
        ),
      )}
    </ul>
  );
  if (!heading) return list;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="py-1">
        <SkeletonLine className="w-1/3 font-semibold" />
      </div>
      {list}
    </div>
  );
}
