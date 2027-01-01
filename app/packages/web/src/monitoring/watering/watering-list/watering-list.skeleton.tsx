import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of the page "Gießen": a group heading and three plant rows with the button "Gießen eintragen",
 * in the boxes of `ObjectRow`, so the button stands below the text on a phone as it does on the loaded page (US-MON-05,
 * US-QS-14, DS-52, DS-53). It shows after the delay (DS-57).
 */
export function WateringListSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <ObjectRowsSkeleton rows={3} heading action />
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
