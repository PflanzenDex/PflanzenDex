import type { ReactNode } from "react";
import { localToday, type MeasurementView } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { massName, valueText } from "../../shared/text";
import { onDate } from "@/shared/lib/format";
import { currentTimeZone } from "../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./measurement-header.de.json";

const t = texts(table);
/** The status of a cutting, compared as a value (FR-QG-12). */
const CUTTING_STATUS = "cutting" as const;

/**
 * The one fact line of the measure sheet (US-WAC-01): the last measurement with its value and date; a cutting is marked
 * beside it, and `action` (the link "Verlauf ansehen" to the history of the plant) sits in the same row. Right after a
 * save the growth of that save stands in the same line, "N cm seit <Datum>" (`growthSince`, US-QS-32, SG-FEED-01): a part
 * of the wrapping row, no reserved line and no card. The trend and the last assessment are read on the page "Verlauf"
 * of the plant, not here (F-0204).
 */
export function MeasurementHeader({
  view,
  growthSince = null,
  action,
}: {
  view: MeasurementView;
  growthSince?: string | null;
  action?: ReactNode;
}) {
  const { last } = view;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <dl className="m-0 flex flex-wrap items-baseline gap-x-2">
          <dt className="font-semibold">{t("last")}</dt>
          <dd className="m-0 text-muted-foreground tabular-nums">
            {last
              ? `${valueText(last.value)} ${onDate(last.date, localToday(new Date(), currentTimeZone()))}`
              : t("none")}
          </dd>
          {growthSince && <dd className="m-0 text-muted-foreground tabular-nums">{growthSince}</dd>}
        </dl>
        {view.status === CUTTING_STATUS && <Badge variant="outline">{t("cutting")}</Badge>}
      </div>
      {action}
    </div>
  );
}

/**
 * What to measure (US-WAC-01): the growth measure of the species and the reminder to measure that dimension at the same place,
 * so the values stay comparable (owner decision 2026-11-09). It is a hint for the form below it, derived, never stored (P-01).
 * The growth and the last assessment are no part of it: the page "Verlauf" of the plant reads them (US-WAC-03, F-0204).
 */
export function MeasureHint({ view }: { view: MeasurementView }) {
  return (
    <dl className="m-0">
      <dt className="font-semibold">{t("what")}</dt>
      {/* "Rosettendurchmesser" is wider than a phone row at 200 % text: a long word breaks at a syllable (DS-63, SG-TYPE-04). */}
      <dd className="m-0 mt-0.5 hyphens-auto text-muted-foreground [overflow-wrap:anywhere]">
        {view.growthMeasure === null
          ? t("measureUnknown")
          : t("measureKnown", { measure: massName(view.growthMeasure) })}{" "}
        {t("measureSame")}
      </dd>
    </dl>
  );
}
