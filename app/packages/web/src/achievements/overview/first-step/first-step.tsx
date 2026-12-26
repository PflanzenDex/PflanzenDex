import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PLANTS_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AchievementStep } from "../../achievements-api";
import { nextStepText } from "../texts";
import table from "../overview.de.json";

const t = texts(table);

/**
 * The first step of a keeper who has earned nothing yet and has plants (US-ACH-02, SG-ONB-02, P-09): the step of the nearest
 * achievement as a row with a chevron to the plants, where the keeper picks one to measure. Without a plant the overview
 * shows the note of the first plant in its place (a measuring step would be impossible, issue 2017).
 */
export function FirstStep({ step }: { step: AchievementStep }) {
  return (
    <GroupedList label={t("firstStep.title")} level={2}>
      <GroupedRow
        variant="object"
        to={PLANTS_MODE_ADDRESS}
        title={nextStepText(step.key, step.specimenName)}
      />
    </GroupedList>
  );
}
