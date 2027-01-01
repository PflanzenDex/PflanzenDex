import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { SkeletonGroup } from "@/shared/ui/skeleton";

/**
 * The page of one device while it loads (US-QS-14, US-QS-32, DS-52, DS-53): its header with the title and the way back to the
 * list at once, below them the card of the record (`ItemCard`): the kind, three facts as a label over its value and one line
 * for the rest. The count of facts is a plausible fixed one, for a record names only what is known (P-08).
 */
export function DevicePageSkeleton(props: { title: string; label: string; back: PageBack }) {
  return (
    // A fallback header: the focus waits for the heading of the loaded page, the name of the device (issue 1097).
    <FullView fallback title={props.title} back={props.back}>
      <SkeletonGroup label={props.label}>
        <div data-skeleton="card" className="rounded-lg border border-border p-3">
          <Stack>
            <SkeletonLine loadingLine className="w-1/4 text-sm" />
            <Stack>
              {[0, 1, 2].map((fact) => (
                <TextPair key={fact}>
                  <SkeletonLine className="w-1/3 text-sm" />
                  <SkeletonLine className="w-2/3" />
                </TextPair>
              ))}
            </Stack>
            <SkeletonLine className="w-3/4 text-sm" />
          </Stack>
        </div>
      </SkeletonGroup>
    </FullView>
  );
}
