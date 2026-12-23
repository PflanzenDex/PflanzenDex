import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

/**
 * Placeholder with the layout of the species catalog on a phone: the search field and three hit rows of name, German
 * name and badge (US-BES-01, DS-52, DS-53). It shows after the delay (DS-57).
 */
export function SpeciesPageSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Skeleton className="h-12 w-full rounded-control" />
          <Stack dense>
            {[0, 1, 2].map((i) => (
              <div key={i} className="min-h-16 rounded-xl border border-border p-3">
                <TextPair>
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-5 w-24" />
                </TextPair>
              </div>
            ))}
          </Stack>
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
