import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FactCard } from "../case-sections/case-sections";

/** Placeholder with the layout of the case page: the name, then two sections of rows with a label above each value (DS-52, DS-53). */
export function CaseSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <Stack>
        <Skeleton className="h-6 w-2/3" />
        {[0, 1].map((section) => (
          <Stack dense key={section}>
            <Skeleton className="h-5 w-1/4" />
            <FactCard>
              {[0, 1, 2].map((row) => (
                <TextPair key={row}>
                  <dt>
                    <Skeleton className="h-4 w-24" />
                  </dt>
                  <dd className="m-0">
                    <Skeleton className="h-5 w-2/3" />
                  </dd>
                </TextPair>
              ))}
            </FactCard>
          </Stack>
        ))}
      </Stack>
    </SkeletonGroup>
  );
}
