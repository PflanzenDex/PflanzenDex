import { Skeleton } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { GROUP } from "../group-classes";

/**
 * The loading picture of a group with one `GroupedRow` that has a title, a meta line and a chevron (US-QS-15, US-QS-32,
 * SG-STATE-02, issue 3121), for example the opener row "Lichtzonen". The row is built as the loaded row is: the title
 * (16 px) and the meta line (14 px) stand one over the other with the 2 px between them, 12 px above and below, and the
 * chevron's 16 px box ends the row, so nothing moves when the content arrives. Decorative and hidden from assistive
 * technology: the status of the skeleton's group says that the view loads. No number in it (P-08).
 */
export function GroupedRowSkeleton() {
  return (
    <ul aria-hidden="true" className={GROUP}>
      <li>
        <div className="flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-3 text-base">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <SkeletonLine className="w-1/4" />
            <SkeletonLine className="w-1/2 text-sm" />
          </span>
          <Skeleton className="size-[16px] shrink-0 rounded-full" />
        </div>
      </li>
    </ul>
  );
}
