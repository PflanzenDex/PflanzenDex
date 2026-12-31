import type { VariegationEventRow } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError } from "../../../../shared/data";
import { GuardedSheet } from "../../../shared/guarded-sheet/guarded-sheet";
import table from "../../plant-variegation.de.json";
import { EventForm, type Submitted } from "../event-form";

const t = texts(table);

/** The sheet of a new event or of a correction (US-VAR-07): it asks before typed input is discarded. */
export function EventSheet(props: {
  open: boolean;
  today: string;
  row: VariegationEventRow | null;
  busy: boolean;
  onSend: (submitted: Submitted, clear: () => void) => Promise<ApiError | null>;
  onClose: () => void;
}) {
  return (
    <GuardedSheet
      title={props.row ? t("form.editTitle") : t("form.newTitle")}
      closeLabel={t("form.close")}
      open={props.open}
      onClose={props.onClose}
    >
      {(round) => (
        <EventForm
          // The sheet keeps its content while closed: the form is keyed by its event, so a correction starts with its values.
          key={`${props.row?.id ?? "new"}:${round}`}
          today={props.today}
          row={props.row}
          busy={props.busy}
          onSend={props.onSend}
          onSaved={props.onClose}
        />
      )}
    </GuardedSheet>
  );
}
