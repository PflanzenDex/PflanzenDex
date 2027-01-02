import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useProgressBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../milestones.de.json";
import { MilestonesSkeleton } from "../milestones.skeleton";

const t = texts(table);

/** "Meilensteine" until its code is there: its header and the shape of its own loading state (US-QS-14, issue 1697). */
export function MilestonesWaiting() {
  return (
    <FullView fallback title={t("title")} back={useProgressBack()}>
      <MilestonesSkeleton label={t("loading")} />
    </FullView>
  );
}
