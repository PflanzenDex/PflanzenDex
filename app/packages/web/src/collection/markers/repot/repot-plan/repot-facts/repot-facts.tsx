import type { ReactNode } from "react";
import { SPECIMEN_STATUS_PLANT, type SpecimenCard } from "@pflanzendex/core";
import { todayLocal } from "@/shared/data";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Fact } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { potFactText } from "../pot-text";
import { useRepotPlan } from "../repot-plan";
import type { RepotPlanView } from "../../repot-api";
import table from "../../repot.de.json";

const t = texts(table);

const rows = (lastRepot: ReactNode, pot: ReactNode): Fact[] => [
  { label: t("facts.last"), value: lastRepot },
  { label: t("facts.pot"), value: pot },
];

/** The two rows before the plan has answered: an empty value while it is on its way, "nicht geladen" when the read failed. */
function pending(failed: boolean): Fact[] {
  const value = failed ? t("facts.failed") : <></>;
  return rows(value, value);
}

/** The two rows of the answered plan; what was never recorded is `null`, which the group reads as "unbekannt" (SG-STATE-06). */
const answered = (view: RepotPlanView): Fact[] =>
  rows(
    view.lastRepot === null ? null : summaryDate(view.lastRepot, todayLocal()),
    view.currentPot === null ? null : potFactText(view.currentPot),
  );

/**
 * The recorded repot facts of a plant in its "Überblick": "Zuletzt umgetopft" and "Topf", read only, as two rows of its group of
 * facts (`children` draws it, issue 2200). They stand whether the keeper switch "repot_planner" is on or off, because they are facts
 * the keeper recorded, not advice (P-12, US-ONB-09, F-0386). Both rows stand from the first paint and only the values fill in,
 * so no row of the tab moves (issue 3109, owner decision 2026-12-22). A failed read says "nicht geladen", not "unbekannt"; the
 * section "Umtopfen" of "Pflege" shows the error with its retry (P-10). A cutting has no repot facts.
 */
export function RepotFacts(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  children: (facts: readonly Fact[]) => ReactNode;
}) {
  const { card } = props;
  const plant = card.status === SPECIMEN_STATUS_PLANT;
  const plan = useRepotPlan(card, plant ? props.access : undefined);
  if (!plant) return props.children([]);
  return props.children(
    plan.value === undefined ? pending(plan.status === "error") : answered(plan.value),
  );
}
