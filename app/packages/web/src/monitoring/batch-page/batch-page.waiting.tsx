import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./batch-page.de.json";
import { BatchPageSkeleton } from "./batch-page.skeleton";

const t = texts(table);

/** "Mehrere eintragen" until its code is there: its header and the shape of its own loading state (US-QS-14, issue 1697). */
export function BatchWaiting() {
  return (
    <FullView fallback title={t("heading")} back={{ label: t("back"), to: PATHS.collection }}>
      <DelayedSkeleton delayMs={0}>
        <BatchPageSkeleton label={t("loading")} />
      </DelayedSkeleton>
    </FullView>
  );
}
