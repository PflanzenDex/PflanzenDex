import type { SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { SlotRender } from "../../plant-layers/layer-ids";
import table from "../../plant-layers/plant-layers.de.json";
import { Slot } from "../../plant-layers/plant-layer/plant-layer.slot";
import { useSubpageBack } from "../use-subpage-back";

const t = texts(table);

/**
 * The page "Verlauf" of a plant (`?page=verlauf`, US-QS-32, F-0204, SG-NAV-04): the one history view of the plant. Its body,
 * the growth line, the curve and the readings, is the part of the care module (`course`); the chevron goes back to the plant,
 * named after it (SG-HEAD-04, SG-NAV-05).
 */
export function HistoryPage(props: {
  card: SpecimenCard;
  course: SlotRender;
  onMeasure: ((card: SpecimenCard) => void) | undefined;
}) {
  const { card, onMeasure } = props;
  const back = useSubpageBack(card);
  return (
    <FullView title={t("history.title")} back={back}>
      <Slot render={props.course} part="course" card={card} measure={() => onMeasure?.(card)} />
    </FullView>
  );
}
