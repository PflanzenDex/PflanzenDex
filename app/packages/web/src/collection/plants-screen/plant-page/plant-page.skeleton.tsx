import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { PlantLayerSkeleton } from "../plant-layers/plant-layer/plant-layer.skeleton";
import table from "./plant-page.de.json";

const t = texts(table);

/**
 * The page of a plant while its code or the Sammlung is on its way (US-QS-14, DS-52, DS-55, issue 1697): the title, the way
 * back and the skeleton of `UnreadPlant`'s pending state, so one shape stands from the first paint until the plant is there.
 */
export function PlantPageSkeleton() {
  const back = useParentBack("collection", "plant");
  return (
    <FullView fallback title={t("title")} back={back}>
      <PlantLayerSkeleton label={t("loading")} />
    </FullView>
  );
}
