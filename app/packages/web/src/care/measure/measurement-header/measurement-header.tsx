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
 * The fact line of the measure sheet (US-WAC-01) and the line under it. The fact line shows the last measurement with its
 * value and date; a cutting is marked beside it. The line under it always stands there and holds `action` (the link
 * "Verlauf ansehen" to the history of the plant) on every width, also when no growth is known. Right after a save the
 * growth of that save, "N cm seit <Datum>" (`growthSince`, US-QS-32, SG-FEED-01), stands beside the link in that same line:
 * the line is one line high with and without it, so nothing moves when the growth arrives (SG-FEED-05). The growth takes
 * the room that is left and ends in an ellipsis if a large text size leaves less (`min-w-0 truncate`); its full words
 * stay in the live region. The trend and the last assessment are read on the page "Verlauf" of the plant, not here (F-0204).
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
    <div className="flex flex-col gap-y-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <dl className="m-0 flex flex-wrap items-baseline gap-x-2">
          <dt className="font-semibold">{t("last")}</dt>
          <dd className="m-0 text-muted-foreground tabular-nums">
            {last
              ? `${valueText(last.value)} ${onDate(last.date, localToday(new Date(), currentTimeZone()))}`
              : t("none")}
          </dd>
        </dl>
        {view.status === CUTTING_STATUS && <Badge variant="outline">{t("cutting")}</Badge>}
      </div>
      {(action || growthSince) && (
        <div data-slot="history-line" className="flex min-w-0 items-center gap-x-3">
          {action && <span className="flex shrink-0">{action}</span>}
          {growthSince && (
            <span className="min-w-0 truncate text-sm text-muted-foreground tabular-nums">
              {growthSince}
            </span>
          )}
        </div>
      )}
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
