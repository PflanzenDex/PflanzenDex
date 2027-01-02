import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import table from "./treatment-page.de.json";
import { useTreatmentsBack } from "./use-treatments-back";

const ui = texts(table);

/** The facts of the loaded page: the plant, the reason, the agent, the date and the status. */
const FACTS = 5;

/**
 * The page of one treatment while its code or the list loads (US-QS-14, DS-52, DS-53): its title and the way back to the
 * list at once, then one row of one line for each fact.
 */
export function TreatmentPageSkeleton() {
  const back = useTreatmentsBack();
  return (
    // A fallback header: the focus waits for the heading of the loaded page (issue 1097).
    <FullView fallback title={ui("title")} back={back}>
      <SkeletonGroup label={ui("loading")}>
        <GroupedRowSkeleton rows={FACTS} lines={1} loadingLine />
      </SkeletonGroup>
    </FullView>
  );
}
