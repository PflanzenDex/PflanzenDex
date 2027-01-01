import type { ReactNode } from "react";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

/**
 * The page of a plant while it loads (US-BES-01, US-QS-23, DS-52, DS-53): the quick actions, 24 px under them the tabs, then in
 * the tab the chips and the photo beside the last measurement, in the order of the page, so nothing moves when it arrives
 * (issue 3069). Shows after the delay (DS-57).
 */
export function PlantLayerSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label}>
        <PageSections>
          <ControlRow nowrap>
            <Skeleton className="h-11 flex-1 rounded-pill" />
            <Skeleton className="h-11 flex-1 rounded-pill" />
            <Skeleton className="h-11 flex-1 rounded-pill" />
          </ControlRow>
          <Stack>
            <Skeleton className="h-13 w-full rounded-pill" />
            <ControlRow>
              <Skeleton className="h-6 w-16 rounded-pill" />
              <Skeleton className="h-6 w-32 rounded-pill" />
            </ControlRow>
            <ControlRow nowrap align="top">
              <Skeleton className="aspect-[4/3] w-20 shrink-0 rounded-card" />
              <div className="flex-1">
                <TextPair>
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-5 w-1/2" />
                </TextPair>
              </div>
            </ControlRow>
          </Stack>
        </PageSections>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}

/** The parts of the plant layer that another module loads (US-QS-23): the growth trend, the measurements, the page "Verlauf", the treatments and "Gießen". */
export type SlotPart = "growth" | "history" | "course" | "care" | "water";

/** The parts drawn as a skeleton while they load. */
export type SkeletonPart = Exclude<SlotPart, "water">;

/** The shape of each part as it stands in the layer (DS-52, DS-53): the one-line trend, two entry rows of the history (as `PlantHistory` draws them while its data loads), the open treatment with the plan button and the done line. "Gießen" stands as its disabled button instead (`plant-layer.tsx`, F-0082). */
const SHAPES: Record<SkeletonPart, ReactNode> = {
  growth: <Skeleton className="h-5 w-3/4" />,
  history: <GroupedRowSkeleton rows={2} lines={3} />,
  course: (
    <>
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-44 w-full max-w-xl rounded-lg" />
      <Skeleton className="h-24 w-full rounded-lg" />
    </>
  ),
  care: (
    <>
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-11 w-40" />
      <Skeleton className="h-5 w-2/3" />
    </>
  ),
};

/**
 * The shape of a part of the plant layer while its chunk loads (US-QS-14, DS-52, DS-53): the part's own layout, so the
 * layer does not move when it arrives. It is a status of its own (the label is read out once) and shows after the delay
 * (DS-57); it is a shaped skeleton, so it is never held (DS-57).
 */
export function PlantSlotSkeleton({ part, label }: { part: SkeletonPart; label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label}>
        <Stack>{SHAPES[part]}</Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
