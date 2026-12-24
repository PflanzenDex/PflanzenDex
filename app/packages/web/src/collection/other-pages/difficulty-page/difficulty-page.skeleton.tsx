import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of the species comparison on a phone: the list's heading and a group of object rows, the
 * shape of the loaded view (DS-52, DS-53, US-QS-32), so the cold load does not shift.
 */
export function DifficultyPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <ObjectRowsSkeleton rows={4} heading />
    </SkeletonGroup>
  );
}
