import { texts } from "@/shared/lib/text-rules/texts";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SkeletonLine } from "@/shared/patterns/states/skeleton-line/skeleton-line";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { FACTS } from "./year-facts";
import table from "./year-in-review.de.json";

const t = texts(table);

/** A block in the place of a number: no number is shown while it loads (P-08). */
const Count = () => <Skeleton className="inline-block h-4 w-5 align-middle" />;

/**
 * The loading picture of the year in review (US-QS-14, DS-52, DS-57, issue 1734): the shape of the loaded year, so the
 * sheet does not grow when the year arrives. It has the two year buttons, the six fact rows, the row of the growth and the
 * opener of the counting rules. The rows carry the fixed texts of the loaded rows, so they wrap as the loaded ones do; only
 * the values are blocks. One status with the loading text (DS-56).
 */
export function YearSkeleton() {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={t("loading")} className="min-w-0">
        <div aria-hidden="true">
          <Stack>
            <ControlRow justify="split">
              <Skeleton className="h-11 w-24 rounded-pill" />
              <Skeleton className="h-11 w-28 rounded-pill" />
            </ControlRow>
            <GroupedList>
              {FACTS.map(([key, label]) => (
                <GroupedRow key={key} title={t(label)} value={<Count />} />
              ))}
              <GroupedRow
                title={t("fact.growth")}
                value={<Count />}
                meta={<SkeletonLine className="w-2/3 text-sm" />}
              />
            </GroupedList>
            <div className="flex min-h-11 items-center">
              <Skeleton className="h-4 w-32" />
            </div>
          </Stack>
        </div>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}
