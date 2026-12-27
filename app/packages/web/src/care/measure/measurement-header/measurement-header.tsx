import type { ReactNode } from "react";
import { localToday, type MeasurementView } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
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
 * The fact line of the measure sheet (US-WAC-01) and the line under it. The fact line stands in two lines of a fixed shape
 * (SG-FEED-05, issue 2940): the label "Letzte Messung" with the badge of a cutting beside it, and under it the last value
 * with its date. Both lines are there before and after a save, with an old date ("am 02.01.2026") and with "heute", with and
 * without the badge, so nothing moves when a save changes the date or the status. The value line has the whole width of the
 * sheet and does not wrap at a normal text size on 360 px, also with a value of 4 digits and an old date; the label line
 * holds the badge, so the badge never takes the room of the value. The line under it always stands there and holds `action`
 * (the link "Verlauf ansehen" to the history of the plant) on every width, also when no growth is known. Right after a save
 * the growth of that save, "N cm gewachsen seit <Datum>" (`growthSince`, US-QS-32, SG-FEED-01), stands beside the link in that same
 * line: the line is as high as the link with and without it, so nothing moves when the growth arrives (SG-FEED-05). The
 * growth takes the room beside the link in at most two lines of small text, which fit in the height of the link at every text
 * size, so it is whole on a 360 px phone (issue 3347); a still longer text ends in an ellipsis, and its full words stay in
 * the live region. The trend and the last assessment are read on the page "Verlauf" of the plant, not here (F-0204).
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
    <TextPair>
      <dl className="m-0">
        <TextPair>
          {/* One line: the label and the badge of a cutting. The label stays the text of the term, the value follows it. */}
          <dt className="inline-flex items-center gap-2 font-semibold">
            {t("last")}
            {view.status === CUTTING_STATUS && <Badge variant="outline">{t("cutting")}</Badge>}
          </dt>
          <dd className="m-0 break-words text-base text-foreground tabular-nums">
            {last
              ? `${valueText(last.value)} ${onDate(last.date, localToday(new Date(), currentTimeZone()))}`
              : t("none")}
          </dd>
        </TextPair>
      </dl>
      {(action || growthSince) && (
        <div data-slot="history-line">
          <ControlRow nowrap>
            {action && <span className="flex shrink-0">{action}</span>}
            {growthSince && (
              <span className="line-clamp-2 min-w-0 text-sm text-muted-foreground tabular-nums">
                {growthSince}
              </span>
            )}
          </ControlRow>
        </div>
      )}
    </TextPair>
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
      <TextPair>
        <dt className="font-semibold">{t("what")}</dt>
        {/* "Rosettendurchmesser" is wider than a phone row at 200 % text: a long word breaks at a syllable (DS-63, SG-TYPE-04). */}
        <dd className="m-0 hyphens-auto text-muted-foreground [overflow-wrap:anywhere]">
          {view.growthMeasure === null
            ? t("measureUnknown")
            : t("measureKnown", { measure: massName(view.growthMeasure) })}{" "}
          {t("measureSame")}
        </dd>
      </TextPair>
    </dl>
  );
}
