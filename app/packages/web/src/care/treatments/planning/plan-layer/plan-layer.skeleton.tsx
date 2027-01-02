import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { PlanBar } from "./plan-form/plan-form";

/** Rows enough to reach past the lower edge of a phone's sheet and of a dialog (starting value, assumption). */
const ROWS = 8;

/** A field of the form: the line of its name and its box, both a `label` like the field they stand for. */
function FieldSkeleton() {
  return (
    <Stack dense>
      <label className="block">
        <SkeletonLine className="w-1/3 text-sm leading-none" />
      </label>
      <label className="block">
        <Skeleton className="h-11 w-full" />
      </label>
    </Stack>
  );
}

/**
 * The loading shape of "Behandlung planen" (DS-52, US-QS-14): the bar with the save disabled, reason, agent and date, the
 * course box, the search and the location filter, the line of the chosen plants and rows of plants, so the layer keeps its
 * height when the plants arrive. The fields and the rows are `label`s like the real ones: a sheet ends so no control is cut
 * (SG-SHEET-02), and with the same controls in the same places it ends at the same edge as with the real content.
 */
export function PlanSheetSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <PlanBar disabled />
      <Stack>
        <FieldSkeleton />
        <FieldSkeleton />
        <FieldSkeleton />
        <label className="flex min-h-[44px] items-center gap-3">
          <Skeleton className="size-5 shrink-0 rounded-sm" />
          <SkeletonLine className="w-3/5" />
        </label>
        <Stack dense>
          <Columns kind="fields">
            <FieldSkeleton />
            <FieldSkeleton />
          </Columns>
          <SkeletonLine className="w-2/5 text-sm" />
          <ul aria-hidden="true" className={OBJECT_GROUP}>
            {Array.from({ length: ROWS }, (_, i) => (
              <li key={i} className="min-w-0">
                <label className="flex min-w-0 items-center gap-2 px-2 py-2">
                  <Skeleton className="size-[56px] shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <TextPair>
                      <SkeletonLine className="w-3/5" />
                      <SkeletonLine className="w-2/5 text-sm" />
                    </TextPair>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </Stack>
      </Stack>
    </SkeletonGroup>
  );
}
