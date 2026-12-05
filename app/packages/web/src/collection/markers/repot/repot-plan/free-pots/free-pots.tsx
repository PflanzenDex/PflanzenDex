import type { PlanPot } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { NoFreePot } from "../pot-step/pot-step";
import { potItemText } from "../pot-text";
import table from "../../repot.de.json";

const t = texts(table);

/**
 * The free pots in the order the API gives, under the label "Freie Töpfe" in both cases (issue 1970, F-0199). Without one, one
 * line and the tinted action "Topf erfassen" (SG-STATE-01, P-09); with pots, they are listed (US-BES-19).
 */
export function FreePots(props: {
  pots: readonly PlanPot[];
  access: PhotoAccess;
  specimenId: string;
}) {
  return (
    <div className="grid gap-1">
      <h3 className="font-semibold">{t("free.heading")}</h3>
      {props.pots.length === 0 ? (
        <NoFreePot access={props.access} specimenId={props.specimenId} />
      ) : (
        <ul aria-label={t("free.heading")} className="m-0 grid list-none gap-1 p-0">
          {props.pots.map((pot) => (
            <li key={pot.id}>{potItemText(pot)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
