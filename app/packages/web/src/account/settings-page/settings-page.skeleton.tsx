import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** The rows of one group in the loading state: a flat group, like the rows of the list (DS-52, DS-53, US-QS-32). */
function SkeletonGroupRows({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-px overflow-hidden rounded-card bg-card">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-none" />
      ))}
    </div>
  );
}

/** Placeholder with the layout of the settings on a phone: three groups of rows, 24 px apart (DS-52, DS-53). */
export function SettingsPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="flex min-w-0 max-w-xl flex-1 flex-col gap-6">
      <SkeletonGroupRows rows={2} />
      <SkeletonGroupRows rows={3} />
      <SkeletonGroupRows rows={2} />
    </SkeletonGroup>
  );
}
