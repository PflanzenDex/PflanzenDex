import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GrowthFrame } from "./growth-frame/growth-frame";

/** The bar that stands for the growth line, the same while its chunk and then its data load. */
const LINE = <Skeleton className="h-5 w-3/4" />;

/**
 * The bar with the one status of the part, for the pending data inside the `GrowthFrame` that stands already: the part shows
 * one shape and no loading text of its own (US-QS-14, SG-SHAPE-09, issue 1697).
 */
export function GrowthLineSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="grid min-w-0">
      {LINE}
    </SkeletonGroup>
  );
}

/**
 * The growth line while its chunk loads (US-QS-32): the frame of the loaded line with a bar of one line in it. One status with
 * the caller's label, read out once (DS-56), and it shows after the delay (DS-57); before the delay the frame keeps its line
 * without drawing anything (SG-STATE-02).
 */
export function PlantGrowthSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton before={<GrowthFrame />}>
      <SkeletonGroup label={label} className="grid min-w-0">
        <GrowthFrame>{LINE}</GrowthFrame>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
