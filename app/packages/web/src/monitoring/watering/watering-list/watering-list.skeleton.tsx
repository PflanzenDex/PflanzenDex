import type { ReactNode } from "react";
import {
  OBJECT_ACTION_BOX,
  OBJECT_BOX,
  OBJECT_TEXT_BOX,
} from "@/shared/lists/grouped-list/row-classes";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** A row with the button "Gießen eintragen" beside its text, in the boxes of the loaded `ObjectRow` (US-QS-14, DS-52). */
function withButton(text: ReactNode) {
  return (
    <div className={OBJECT_BOX}>
      <div className={OBJECT_TEXT_BOX}>{text}</div>
      <div className={OBJECT_ACTION_BOX}>
        <Skeleton className="h-11 w-36" />
      </div>
    </div>
  );
}

/**
 * Placeholder with the layout of the page "Gießen": a group heading and three plant rows with their button, which stands
 * below the text on a phone as it does on the loaded page (US-MON-05, US-QS-14, DS-52, DS-53). It shows after the delay
 * (DS-57).
 */
export function WateringListSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <ObjectRowsSkeleton rows={3} heading frame={withButton} />
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
