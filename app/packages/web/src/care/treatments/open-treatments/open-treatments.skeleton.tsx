import { Skeleton } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of two open treatments in one group on a phone (DS-52, DS-53). It is decorative: the page announces
 * the one loading status, so the screen reader hears a single "loading" (DS-56).
 */
export function OpenTreatmentsSkeleton() {
  return <Skeleton className="h-40 w-full rounded-card" />;
}
