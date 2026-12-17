import { SkeletonGroup } from "@/shared/ui/skeleton";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";

/**
 * The page "Notizen" while the note loads (US-QS-32, SG-STATE-02, DS-52, DS-57, F-0139): the rows of a note of a few lines,
 * the last one shorter, as the loaded text starts. It shows at once, because the keeper opened this page and waits for exactly
 * this text; the hint above it stays in place. The length of a note is unknown, so the rows stand for a short one, and nothing
 * stands below them that could move (SG-FEED-05).
 */
export function NotesSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="grid min-w-0">
      <SkeletonLine loadingLine className="w-full" />
      <SkeletonLine className="w-full" />
      <SkeletonLine className="w-2/3" />
    </SkeletonGroup>
  );
}
