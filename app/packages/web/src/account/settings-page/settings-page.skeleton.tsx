import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

/** The rows of one group in the loading state: a flat group, like the rows of the list (DS-52, DS-53, US-QS-32). */
function SkeletonGroupRows({ rows }: { rows: number }) {
  return (
    <div className="divide-y divide-card overflow-hidden rounded-card bg-card">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-none" />
      ))}
    </div>
  );
}

/** Placeholder with the layout of the settings on a phone: three groups of rows, 24 px apart (DS-52, DS-53). */
export function SettingsPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <PageSections>
        <SkeletonGroupRows rows={2} />
        <SkeletonGroupRows rows={3} />
        <SkeletonGroupRows rows={2} />
      </PageSections>
    </SkeletonGroup>
  );
}
