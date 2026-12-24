import { SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./operator-page.de.json";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";

const t = texts(table);

/** Placeholder with the layout of the operator page on a phone: the group of five topic rows (DS-52, DS-53, SG-SHAPE-03). */
export function OperatorPageSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="min-w-0">
      <GroupedRowSkeleton rows={5} loadingLine />
    </SkeletonGroup>
  );
}

/**
 * The body of "Betreiber" while its page loads (US-ACC-05, DS-52, DS-57): the five topic rows of the page. The start frame
 * draws the same body as the route does, so it is exported through the module's index (issue 2230).
 */
export function OperatorRouteBody() {
  return (
    <DelayedSkeleton>
      <OperatorPageSkeleton label={t("operator.loading")} />
    </DelayedSkeleton>
  );
}
