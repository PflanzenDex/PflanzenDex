import { texts } from "@/shared/lib/text-rules/texts";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import table from "./species-picture.de.json";

const t = texts(table);

/**
 * The room of the catalog picture while the picture or its code is on the way (US-POK-03, SG-PHOTO-01): 4:3 from the start,
 * drawn after the delay (DS-57).
 */
export function SpeciesPictureSkeleton() {
  return (
    <div className="w-full">
      <DelayedSkeleton before={<div className="aspect-[4/3]" />}>
        <SkeletonGroup label={t("picture.loading")}>
          <Skeleton className="aspect-[4/3] w-full rounded-tile" />
        </SkeletonGroup>
      </DelayedSkeleton>
    </div>
  );
}
