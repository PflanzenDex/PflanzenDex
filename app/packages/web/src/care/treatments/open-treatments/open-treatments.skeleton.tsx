import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Skeleton } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of two open treatments on a phone (DS-52, DS-53). It is decorative: the page announces
 * the one loading status, so the screen reader hears a single "loading" (DS-56).
 */
export function OpenTreatmentsSkeleton() {
  return (
    <Stack dense>
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-36 w-full" />
    </Stack>
  );
}
