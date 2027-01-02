import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * The actions of a pot label while it loads (US-BES-17, DS-52, DS-53): the three buttons, each with its state line, and the
 * link to the plant; the header stands above it. Shows after the delay (DS-57), at once inside a skeleton that is already due.
 */
export function PotLabelSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          {["water", "fertilize", "measure"].map((action) => (
            <ControlRow key={action} stack>
              <Skeleton data-skeleton="action" className="h-12 w-full rounded-pill sm:w-32" />
              <SkeletonLine className="w-1/2 text-sm" />
            </ControlRow>
          ))}
          <div className="flex h-11 items-center justify-center">
            <SkeletonLine loadingLine className="w-32" />
          </div>
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
