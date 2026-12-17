import { SPECIMEN_STATUS_PLANT, type SpecimenCard } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { CurrentPot } from "../plan-lines/plan-lines";
import { useRepotPlan } from "../repot-plan";
import table from "../../repot.de.json";

const t = texts(table);

/**
 * The recorded repot facts of a plant in its "Überblick": "Zuletzt umgetopft" and "Topf", read only. They stand whether the
 * keeper switch "repot_planner" is on or off, because they are facts the keeper recorded, not advice (P-12, US-ONB-09, F-0386).
 * Never recorded reads "unbekannt" (SG-STATE-06). A cutting has no repot facts; a failed or loading read shows nothing here:
 * the section "Umtopfen" of "Pflege" shows the error with its retry (P-10).
 */
export function RepotFacts(props: { card: SpecimenCard; access: PhotoAccess }) {
  const { card } = props;
  const plan = useRepotPlan(card, card.status === SPECIMEN_STATUS_PLANT ? props.access : undefined);
  const view = plan.value;
  if (view === undefined) return null;
  return (
    <div className="grid gap-0.5 text-sm">
      <p>
        {view.lastRepot === null
          ? t("plan.lastUnknown")
          : t("plan.lastKnown", { date: dateText(view.lastRepot) })}
      </p>
      <CurrentPot pot={view.currentPot} />
    </div>
  );
}
