import type { TreatmentListRow } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { dateText } from "../../../shared/text";

/** One open treatment of the plant with "Abhaken" (US-BEH-02); a row of the list "Offene Behandlungen"; a row action is tinted, the layer has no second filled button (US-QS-15). */
export function OpenRow(props: { row: TreatmentListRow; busy: boolean; onDone: () => void }) {
  const { row } = props;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border p-2">
      <span className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {/* The reason and the status break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
        {metaParts(
          <>
            <strong>{row.reason}</strong>
            {" · "}
            {row.status.text}
          </>,
        )}
        <span className="block text-muted-foreground">Fällig am {dateText(row.dueAt)}</span>
      </span>
      <Button
        type="button"
        variant="tinted"
        size="sm"
        disabled={props.busy}
        aria-label={`${row.reason} bei ${row.specimenName} als erledigt abhaken`}
        onClick={props.onDone}
      >
        Abhaken
      </Button>
    </div>
  );
}
