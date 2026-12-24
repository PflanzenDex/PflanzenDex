import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * Placeholder with the layout of the page "Gießen" on a phone: a group heading and three plant rows (56 px thumbnail, name and
 * meta line, the button), as `ObjectRow` draws them (US-MON-05, DS-52, DS-53). It shows after the delay (DS-57).
 */
export function WateringListSkeleton({ label }: { label: string }) {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack dense>
          <Skeleton className="h-5 w-32" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-card bg-card p-2">
              <ControlRow nowrap>
                <Skeleton className="size-14 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <TextPair>
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-4 w-3/4" />
                  </TextPair>
                </div>
                <Skeleton className="h-11 w-20" />
              </ControlRow>
            </div>
          ))}
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
