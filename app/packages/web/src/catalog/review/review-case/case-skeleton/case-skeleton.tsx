import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Placeholder with the layout of the case page: the name, then two sections of rows with a label above each value (DS-52, DS-53). */
export function CaseSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="flex min-w-0 flex-col gap-4">
      <Skeleton className="h-6 w-2/3" />
      {[0, 1].map((section) => (
        <div key={section} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-1/4" />
          <div className="flex flex-col gap-3 rounded-card bg-card p-4">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex flex-col gap-1">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-5 w-2/3" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}
