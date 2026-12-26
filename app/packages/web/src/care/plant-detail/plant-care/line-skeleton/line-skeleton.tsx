import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { SkeletonGroup } from "@/shared/ui/skeleton";

/** The line a part fills once it is there: `className` carries the text size of that line (US-QS-14, DS-52). */
export const LineSkeleton = ({ label, className }: { label: string; className: string }) => (
  <SkeletonGroup label={label}>
    <SkeletonLine className={className} />
  </SkeletonGroup>
);
