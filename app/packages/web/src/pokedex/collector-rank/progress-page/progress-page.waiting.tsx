import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useSpeciesModeBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./progress-page.de.json";
import { ProgressSkeleton } from "./progress-page.skeleton";

const t = texts(table);

/** "Fortschritt" until its code is there: its header and the shape of its own loading state (US-QS-14, issue 1697). */
export function ProgressWaiting() {
  return (
    <FullView fallback title={t("title")} back={useSpeciesModeBack()}>
      <ProgressSkeleton label={t("loading")} uncounted={0} />
    </FullView>
  );
}
