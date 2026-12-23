import type { TreatmentListRow } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { RoundCheck } from "@/shared/ui/round-check";
import { SwipeRow } from "@/shared/patterns/elements/swipe-row/swipe-row";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { overdueChip } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText } from "../../../shared/text";
import table from "../plant-care.de.json";

const ui = texts(table);

/**
 * One open treatment of the plant (US-BEH-02); a row of the list "Offene Behandlungen". Since US-QS-18 (issue 2434) the round
 * check at the leading edge ticks it off at once, and a swipe towards the trailing edge is the shortcut; there is no button
 * "Abhaken" any more (SG-BTN-01). The accessible name of the check is the one of the former button.
 */
export function OpenRow(props: { row: TreatmentListRow; busy: boolean; onDone: () => void }) {
  const { row } = props;
  const done = () => {
    if (!props.busy) props.onDone();
  };
  return (
    <SwipeRow
      className="rounded-lg"
      rowClassName="rounded-lg border border-border p-2"
      disabled={props.busy}
      onSwipe={done}
    >
      <ControlRow nowrap>
        <RoundCheck
          busy={props.busy}
          aria-label={ui("checkLabel", { reason: row.reason, name: row.specimenName })}
          onClick={done}
        />
        <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
          {/* The reason and the status break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
          {metaParts(
            <>
              <strong>{row.reason}</strong>
              {" · "}
              {overdueChip(row.status.text) ?? row.status.text}
            </>,
          )}
          <span className="block text-muted-foreground">
            {ui("dueOn", { date: dateText(row.dueAt) })}
          </span>
        </span>
      </ControlRow>
    </SwipeRow>
  );
}
