import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AchievementItem } from "../../achievements-api";
import { ACHIEVEMENT_NAMES, MISSING_TEXTS, germanDate, nextStepText } from "../texts";
import table from "../overview.de.json";

const t = texts(table);

/**
 * An earned achievement as one row (US-QS-32, SG-LIST-03): the name, then "Erreicht am …" with the plant. The whole row is the
 * target and opens the plant's own page (SG-NAV-04, SG-TOUCH-02); an achievement without a plant has no link, because there is
 * nothing to open (issue 2018).
 */
function Earned({ item }: { item: AchievementItem }) {
  const name = ACHIEVEMENT_NAMES[item.id] ?? item.id;
  const date = item.earnedOn ? germanDate(item.earnedOn) : t("card.unknown");
  const meta = item.specimenName
    ? t("card.earnedOnWith", { date, plant: item.specimenName })
    : t("card.earnedOn", { date });
  return (
    <GroupedRow
      variant="object"
      to={item.specimenId ? plantAddress(item.specimenId) : undefined}
      title={item.isNew ? t("card.newTitle", { name }) : name}
      meta={meta}
    />
  );
}

/** An open achievement as one row: the name, the next step and what is missing, each on its own line (US-ACH-02, P-08). */
function Open({ item }: { item: AchievementItem }) {
  const step = item.nextStep;
  return (
    <GroupedRow
      variant="object"
      title={ACHIEVEMENT_NAMES[item.id] ?? item.id}
      meta={
        <>
          {step && (
            <span className="block">
              {t("card.nextStep", { step: nextStepText(step.key, step.specimenName) })}
            </span>
          )}
          {item.missing && (
            <span className="block">
              {MISSING_TEXTS[item.missing] ?? t("card.missingFallback")}
            </span>
          )}
        </>
      }
    />
  );
}

/** The rows of each state: earned newest first, open in the order of the definitions (US-ACH-02). */
export const CARDS = { earned: Earned, open: Open };
