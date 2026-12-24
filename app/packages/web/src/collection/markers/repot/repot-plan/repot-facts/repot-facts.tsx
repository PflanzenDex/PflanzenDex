import { SPECIMEN_STATUS_PLANT, type SpecimenCard } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { CurrentPot } from "../plan-lines/plan-lines";
import { useRepotPlan } from "../repot-plan";
import type { RepotPlanView } from "../../repot-api";
import table from "../../repot.de.json";

const t = texts(table);

/** The two lines before the plan has answered: the labels alone while it is on its way, "nicht geladen" when the read failed. */
function Pending({ failed }: { failed: boolean }) {
  return (
    <>
      <p>{failed ? t("plan.lastFailed") : t("plan.lastOpen")}</p>
      <p>{failed ? t("pot.currentFailed") : t("pot.currentOpen")}</p>
    </>
  );
}

/** The two lines of the answered plan; what was never recorded reads "unbekannt" (SG-STATE-06). */
function Answered({ view }: { view: RepotPlanView }) {
  return (
    <>
      <p>
        {view.lastRepot === null
          ? t("plan.lastUnknown")
          : t("plan.lastKnown", { date: dateText(view.lastRepot) })}
      </p>
      <CurrentPot pot={view.currentPot} />
    </>
  );
}

/**
 * The recorded repot facts of a plant in its "Überblick": "Zuletzt umgetopft" and "Topf", read only. They stand whether the
 * keeper switch "repot_planner" is on or off, because they are facts the keeper recorded, not advice (P-12, US-ONB-09, F-0386).
 * Both lines stand from the first paint and only the values fill in, so no row of the tab moves (issue 3109, owner decision
 * 2026-12-22). A failed read says "nicht geladen", not "unbekannt"; the section "Umtopfen" of "Pflege" shows the error with its
 * retry (P-10). A cutting has no repot facts.
 */
export function RepotFacts(props: { card: SpecimenCard; access: PhotoAccess }) {
  const { card } = props;
  const plant = card.status === SPECIMEN_STATUS_PLANT;
  const plan = useRepotPlan(card, plant ? props.access : undefined);
  if (!plant) return null;
  return (
    <div className="text-base">
      <TextPair>
        {plan.value === undefined ? (
          <Pending failed={plan.status === "error"} />
        ) : (
          <Answered view={plan.value} />
        )}
      </TextPair>
    </div>
  );
}
