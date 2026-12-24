import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./search-view.de.json";

const t = texts(table);

/**
 * Placeholder with the layout of the hit list on a phone: three rows of name, German name and badge (DS-52, DS-53). It shows
 * after the delay of DS-57 (issue 1726): a search that ends sooner shows no skeleton and no status.
 */
export function SearchResultsSkeleton() {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={t("running")}>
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
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
