import { useSearchParams } from "react-router";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import {
  LABELS_PLANT_PARAM,
  PATHS,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./print-labels-page.de.json";
import { PrintLabelsSkeleton } from "./print-labels-page.skeleton";

const t = texts(table);

/** Opened from a plant (owner answer Q-133), the way back leads there; else to the Sammlung. */
export function useLabelsBack(plantId: string) {
  const toPlant = usePlaceBack(t("backToPlant"), plantAddress(plantId));
  return plantId ? toPlant : { label: t("back"), to: PATHS.collection };
}

/** "Etiketten drucken" until its code is there: its header and the shape of its own loading state (US-QS-14, issue 1697). */
export function PrintLabelsWaiting() {
  const [params] = useSearchParams();
  const back = useLabelsBack(params.get(LABELS_PLANT_PARAM) ?? "");
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <FullView fallback title={t("heading")} back={back}>
        <DelayedSkeleton delayMs={0}>
          <PrintLabelsSkeleton label={t("loading")} />
        </DelayedSkeleton>
      </FullView>
    </div>
  );
}
