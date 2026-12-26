import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { ObjectRowsSkeleton } from "@/shared/lists/object-row-skeleton/object-row-skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./search-view.de.json";

const t = texts(table);

/**
 * Placeholder with the layout of the hit list on a phone: three object rows, as `HitList` draws them (DS-52, DS-53, issue
 * 2252). It shows after the delay of DS-57 (issue 1726): a search that ends sooner shows no skeleton and no status.
 */
export function SearchResultsSkeleton() {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={t("running")}>
        <ObjectRowsSkeleton rows={3} />
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
