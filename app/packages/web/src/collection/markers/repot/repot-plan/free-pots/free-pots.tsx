import { useRef } from "react";
import type { PlanPot } from "@pflanzendex/core";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { NoFreePot } from "../pot-step/pot-step";
import { potItemText } from "../pot-text";
import table from "../../repot.de.json";

const t = texts(table);

/**
 * The free pots as a section of the tab of its own, under its label "Freie Töpfe" at the level of the other labels (issue 1970,
 * F-0199, SG-HEAD-03), after "Umtopfen" so its lines are not taken for the content of a sub-heading. Without a pot, one line and
 * the tinted action "Topf erfassen" (SG-STATE-01, P-09); with pots, they are listed in the order the plan gives (US-BES-19). The
 * label takes the focus when the pot form closes (it has `tabindex` -1 for that, WCAG 2.4.3).
 */
export function FreePots(props: {
  pots: readonly PlanPot[];
  access: PhotoAccess;
  specimenId: string;
}) {
  const section = useRef<HTMLDivElement>(null);
  const focusLabel = () => {
    const heading = section.current?.closest("section")?.querySelector<HTMLElement>("h2");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  };
  return (
    <GroupedList free label={t("free.heading")} level={2}>
      <div ref={section}>
        {props.pots.length === 0 ? (
          <NoFreePot access={props.access} specimenId={props.specimenId} onClosed={focusLabel} />
        ) : (
          <ul aria-label={t("free.heading")} className="m-0 grid list-none gap-1 p-0">
            {props.pots.map((pot) => (
              <li key={pot.id}>{potItemText(pot)}</li>
            ))}
          </ul>
        )}
      </div>
    </GroupedList>
  );
}
