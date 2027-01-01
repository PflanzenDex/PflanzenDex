import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton } from "@/shared/ui/skeleton";
import { OBJECT_GROUP } from "../grouped-list/group-classes";

/** The box of one row: 8 px around the thumbnail and the lines beside it. */
const ROW_TEXT = "flex min-w-0 items-center gap-2 px-2 py-2";

type Frame = (text: ReactNode) => ReactNode;

/** One row: the thumbnail, the title line and the meta line, in the boxes of the list that frames them, if it does. */
function Row({ frame }: { frame: Frame | undefined }) {
  const parts = (
    <>
      <Skeleton className="size-[56px] shrink-0 rounded-lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <Skeleton className="my-1 h-4 w-3/5" />
        <Skeleton className="h-5 w-2/5" />
      </span>
    </>
  );
  if (!frame) return <li className={ROW_TEXT}>{parts}</li>;
  return <li>{frame(<div className={cn("flex-1", ROW_TEXT)}>{parts}</div>)}</li>;
}

/**
 * The rows of an object list while it loads (SG-STATE-02, US-QS-32, FX-35 step 5): one group of rows with the 56 px
 * thumbnail box and the title and meta line of an `ObjectRow`, so the loaded list takes the same height and nothing
 * shifts. Decorative and hidden from assistive technology: the page's own status says that it loads. No number in it (P-08).
 * `heading` adds the line of the heading above the group, as the loaded `GroupedList` with a sticky label has it, so the
 * rows stand still when the heading with the count arrives (US-QS-32). `frame` puts the text part of each row into the
 * boxes of a row with something beside its text, such as the button of the watering list (US-QS-14).
 */
export function ObjectRowsSkeleton(props: { rows: number; heading?: boolean; frame?: Frame }) {
  const { rows, heading = false, frame } = props;
  const list = (
    <ul aria-hidden="true" className={OBJECT_GROUP}>
      {Array.from({ length: rows }, (_, i) => (
        <Row key={i} frame={frame} />
      ))}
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
