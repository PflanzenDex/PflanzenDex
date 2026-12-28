import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The label of a section, in the text of the heading that replaces it. */
const LABEL = "w-1/3 text-base font-semibold";

/**
 * The sections of `PlantCare` as they stand while their data is on the way: "Behandlungen" with the line of the open
 * treatments, the plan button and the line of the done ones, and for a plant "Pflegephase" with its one row.
 */
function Sections({ phase }: { phase: boolean }) {
  return (
    <PageSections>
      <Stack dense>
        <SkeletonLine className={LABEL} />
        <Stack dense>
          <SkeletonLine className="w-1/2 text-base" />
          <Skeleton className="h-11 w-full rounded-pill" />
          <SkeletonLine className="w-1/2 text-sm" />
        </Stack>
      </Stack>
      {phase ? (
        <Stack dense>
          <SkeletonLine className={LABEL} />
          <GroupedRowSkeleton />
        </Stack>
      ) : null}
    </PageSections>
  );
}

/**
 * "Pflege" of the plant page while its chunk loads (US-QS-14, DS-52, DS-53): the boxes of the loading state of the part
 * itself, so what stands below it moves neither when the part arrives nor when this shape shows. Before the delay of DS-57
 * the boxes keep their place unseen (SG-STATE-02).
 */
export function PlantCareSkeleton({ label, phase }: { label: string; phase: boolean }) {
  const sections = <Sections phase={phase} />;
  return (
    <DelayedSkeleton
      before={
        <div aria-hidden="true" className="invisible">
          {sections}
        </div>
      }
    >
      <SkeletonGroup label={label}>{sections}</SkeletonGroup>
    </DelayedSkeleton>
  );
}
