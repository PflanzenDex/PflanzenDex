import type { ReactNode } from "react";
import { localToday, type MeasurementView } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { GrowthSummary } from "./growth-summary/growth-summary";
import { dateText, massName, QUALITY_NAME, valueText } from "../../shared/text";
import { onDate } from "@/shared/lib/format";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { currentTimeZone } from "../../../shared/data";

/**
 * The one fact line of the measure page (US-WAC-01): the last measurement with its value and date; a cutting is marked
 * beside it, and `action` (the link to the course) sits in the same row. The other facts are in the layer of the
 * course (`MeasurementFacts`), so the page keeps only the form and this line.
 */
export function MeasurementHeader({ view, action }: { view: MeasurementView; action?: ReactNode }) {
  const { last } = view;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <dl className="m-0 flex flex-wrap items-baseline gap-x-2">
          <dt className="font-semibold">Letzte Messung</dt>
          <dd className="m-0 text-muted-foreground tabular-nums">
            {last
              ? `${valueText(last.value)} ${onDate(last.date, localToday(new Date(), currentTimeZone()))}`
              : "noch keine Messung"}
          </dd>
        </dl>
        {view.status === "cutting" && <Badge variant="outline">Steckling</Badge>}
      </div>
      {action}
    </div>
  );
}

/** What to measure, the rate and trend and the last assessment (US-WAC-01, US-WAC-03); derived, never stored (P-01). */
export function MeasurementFacts({ view }: { view: MeasurementView }) {
  const { last, lastRating } = view;
  return (
    <dl className="m-0 grid gap-3">
      <div>
        <dt className="font-semibold">Was messen?</dt>
        <dd className="m-0 mt-0.5 text-muted-foreground">
          {view.growthMeasure === null
            ? "Wachstumsmaß unbekannt: Wähle selbst Höhe, Rosettendurchmesser oder Trieblänge und bleib dabei."
            : `${massName(view.growthMeasure)}.`}{" "}
          Miss immer dasselbe Maß an derselben Stelle, sonst sind die Werte nicht vergleichbar.
        </dd>
      </div>
      <GrowthSummary growth={view.growth} />
      <div>
        <dt className="font-semibold">Letzte Qualität</dt>
        <dd className="m-0 mt-0.5 text-muted-foreground">
          {/* The rating, the date and the note break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
          {lastRating && last
            ? metaParts(
                [QUALITY_NAME[lastRating], dateText(last.date), last.note]
                  .filter(Boolean)
                  .join(" · "),
              )
            : "noch keine Bewertung"}
        </dd>
      </div>
    </dl>
  );
}
