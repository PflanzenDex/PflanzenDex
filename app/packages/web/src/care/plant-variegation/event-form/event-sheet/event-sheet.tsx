import { useState } from "react";
import type { VariegationEventRow } from "@pflanzendex/core";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError } from "../../../../shared/data";
import table from "../../plant-variegation.de.json";
import { EventForm, type Submitted } from "../event-form";

const t = texts(table);

/**
 * The sheet of a new event or of a correction (US-VAR-07): typed input asks "Eingabe verwerfen?" before the sheet closes or
 * the page is left (SG-FORM-06). The form starts over after each close: what was typed is saved or discarded by then.
 */
export function EventSheet(props: {
  open: boolean;
  today: string;
  row: VariegationEventRow | null;
  busy: boolean;
  onSend: (submitted: Submitted, clear: () => void) => Promise<ApiError | null>;
  onClose: () => void;
}) {
  const [round, setRound] = useState(0);
  return (
    <PageGuard onBack={props.onClose} parentSearch="">
      {(close, refusals) => (
        <ResponsiveModal
          title={props.row ? t("form.editTitle") : t("form.newTitle")}
          closeLabel={t("form.close")}
          open={props.open}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          closeRefusals={refusals}
          onExited={() => setRound((n) => n + 1)}
        >
          <EventForm
            // The sheet keeps its content while closed: the form is keyed by its event, so a correction starts with its values.
            key={`${props.row?.id ?? "new"}:${round}`}
            today={props.today}
            row={props.row}
            busy={props.busy}
            onSend={props.onSend}
            onSaved={props.onClose}
          />
        </ResponsiveModal>
      )}
    </PageGuard>
  );
}
