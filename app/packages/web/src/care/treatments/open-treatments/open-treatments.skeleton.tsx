import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of two open treatments in one group on a phone (DS-52, DS-53). With a `label` it is the one
 * loading status of its region (DS-56), as on the page "Behandlungen" of "Heute"; without one it is decorative, where the
 * page or the layer around it already says that it loads, so the screen reader hears a single "loading".
 */
export function OpenTreatmentsSkeleton({ label }: { label?: string }) {
  const block = <Skeleton className="h-40 w-full rounded-card" />;
  return label === undefined ? block : <SkeletonGroup label={label}>{block}</SkeletonGroup>;
}
