import type { VariegationEventRow } from "@pflanzendex/core";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Button } from "@/shared/ui/button.with-write";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { VARIEGATION_TYPE_NAME } from "../../../shared/text";
import table from "../../plant-variegation.de.json";
import { EventPhoto } from "../event-photo/event-photo";

const t = texts(table);

export interface RowActions {
  readonly busy: boolean;
  readonly onEdit: (row: VariegationEventRow) => void;
  readonly onRemove: (row: VariegationEventRow) => void;
}

/** "Bearbeiten" and "Entfernen" of one event; each name says which event it is for. */
function Actions(props: { row: VariegationEventRow; actions: RowActions }) {
  const { row, actions } = props;
  const names = { type: VARIEGATION_TYPE_NAME[row.type], date: dateText(row.date) };
  return (
    <ControlRow justify="end">
      <Button
        type="button"
        variant="plain"
        size="sm"
        className="w-auto"
        aria-label={t("editLabel", names)}
        // It writes nothing: while a removal runs the press is dropped, and the button stays as it looks (US-QS-32).
        onClick={() => {
          if (!actions.busy) actions.onEdit(row);
        }}
      >
        {t("edit")}
      </Button>
      <Button
        type="button"
        variant="destructive-plain"
        size="sm"
        className="w-auto"
        writing={actions.busy}
        needsNetwork
        aria-label={t("removeLabel", names)}
        onClick={() => actions.onRemove(row)}
      >
        {t("remove")}
      </Button>
    </ControlRow>
  );
}

/**
 * One event of the history (US-VAR-07): what happened, the date, the leaf note, the photo and, unless the function is off
 * or the plant takes no more events, correct and remove. A row of the group of the list, not a card of its own (SG-SHAPE-03).
 */
export function EventRow(props: {
  row: VariegationEventRow;
  access: PhotoAccess;
  specimenId: string;
  /** `undefined`: the event is read only (US-ONB-09). */
  actions?: RowActions | undefined;
}) {
  const { row } = props;
  return (
    <div className="min-w-0 px-4 py-3 [overflow-wrap:anywhere]">
      <Stack dense>
        <TextPair>
          <p className="font-semibold">{VARIEGATION_TYPE_NAME[row.type]}</p>
          <p className="text-muted-foreground">{dateText(row.date)}</p>
          {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
        </TextPair>
        {row.photo ? (
          <EventPhoto
            access={props.access}
            specimenId={props.specimenId}
            row={{ ...row, photo: row.photo }}
          />
        ) : null}
        {props.actions ? <Actions row={row} actions={props.actions} /> : null}
      </Stack>
    </div>
  );
}
