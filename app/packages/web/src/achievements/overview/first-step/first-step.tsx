import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  ADD_PLANT_ADDRESS,
  PLANTS_MODE_ADDRESS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AchievementStep } from "../../achievements-api";
import { nextStepText } from "../texts";
import table from "../overview.de.json";

const t = texts(table);

/**
 * The one hint of a keeper who has earned nothing yet (US-ACH-02, SG-ONB-02, P-09): the one step that is possible, as an action.
 * Without a plant the step is the first plant, a filled "Pflanze anlegen" (a measuring step would be impossible, issue 2017);
 * with plants it is the step of the nearest achievement, a row with a chevron to the plants, where the keeper picks one to measure.
 */
export function FirstStep({ step, noPlant }: { step: AchievementStep; noPlant: boolean }) {
  if (noPlant) {
    return (
      <EmptyState
        level={2}
        title={t("firstStep.noPlant")}
        action={{ label: t("firstStep.create"), to: ADD_PLANT_ADDRESS }}
      />
    );
  }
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
