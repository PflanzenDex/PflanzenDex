import { useState, type RefObject } from "react";
import { useLocation } from "react-router";
import { localToday, type MeasurementRow } from "@pflanzendex/core";
import { currentTimeZone, type ApiError } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { focusModalTitle } from "@/shared/patterns/responsive/responsive-modal/responsive-modal.focus";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";
import { useSay } from "@/shared/platform/announcer/use-say";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { RefusalAlert } from "../../../../shared/notices/notices";
import { dateText, valueText } from "../../../../shared/text";
import table from "../reading-edit.de.json";
import { ReadingForm } from "../reading-form/reading-form";
import type { ReadingWrites } from "../use-reading-writes";

const t = texts(table);

/** The two actions of a reading: "Bearbeiten" opens the form in the same sheet, "Löschen" deletes at once (SG-SHEET-06). */
function ReadingActions(props: {
  busy: boolean;
  refusal: ApiError | null;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Stack>
      <NetworkSlot>
        <Button type="button" variant="tinted" size="touch" onClick={props.onEdit}>
          {t("edit")}
        </Button>
        <Button
          type="button"
          variant="destructive-plain"
          size="touch"
          needsNetwork
          aria-disabled={props.busy || undefined}
          onClick={() => {
            if (!props.busy) props.onDelete();
          }}
        >
          {t("delete")}
        </Button>
      </NetworkSlot>
      {props.refusal && <RefusalAlert error={props.refusal} />}
    </Stack>
  );
}

/** The content of the sheet: the two actions, or the form of "Bearbeiten" in the same place (SG-SHEET-03). */
function ReadingBody(props: {
  row: MeasurementRow;
  step: "actions" | "form";
  writes: ReadingWrites;
  refusal: ApiError | null;
  onEdit: () => void;
  onDelete: () => void;
  onSaved: () => void;
}) {
  const { row, writes } = props;
  const say = useSay();
  if (props.step === "actions")
    return (
      <ReadingActions
        busy={writes.busy}
        refusal={props.refusal}
        onEdit={props.onEdit}
        onDelete={props.onDelete}
      />
    );
  return (
    <ReadingForm
      row={row}
      today={localToday(new Date(), currentTimeZone())}
      onSend={(input) =>
        writes.correct(row, input, (answer) => say(t("saved", { date: dateText(answer.date) })))
      }
      onSaved={props.onSaved}
    />
  );
}

/**
 * The sheet of one reading (US-WAC-08): named by the reading, with "Bearbeiten" and "Löschen". "Bearbeiten" replaces the content by
 * the form in the same sheet (SG-SHEET-03). "Löschen" asks the page to delete and closes the sheet once the delete is done; a
 * refusal shows here, at the button, and the sheet stays (P-10). The focus returns to what opened it (`returnTo`, SG-SHEET-08);
 * after a delete the page points it at the undo (US-QS-08). The sheet opens on its title: the first control is no action, so a
 * stray Enter deletes nothing (SG-SHEET-07). A changed value asks "Eingabe verwerfen?" before the sheet closes or the page
 * is left (SG-FORM-06).
 */
export function ReadingSheet(props: {
  row: MeasurementRow;
  open: boolean;
  returnTo: RefObject<HTMLElement | null>;
  writes: ReadingWrites;
  /** Deletes the reading; the refusal, or `null` when the reading is gone and its undo row shows. */
  onDelete: () => Promise<ApiError | null>;
  onClose: () => void;
  onExited: () => void;
}) {
  const { row } = props;
  const [step, setStep] = useState<"actions" | "form">("actions");
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  // The plant of the page "Verlauf": the page below a direct link.
  const below = new URLSearchParams(useLocation().search);
  below.delete(PLANT_SUBPAGE_PARAM);
  const remove = async () => {
    setRefusal(null);
    const error = await props.onDelete();
    if (error) setRefusal(error);
    else props.onClose();
  };
  const name = t("name", { value: valueText(row.value), date: dateText(row.date) });
  return (
    <PageGuard onBack={props.onClose} parentSearch={`?${below.toString()}`}>
      {(close, refusals) => (
        <ResponsiveModal
          title={step === "form" ? t("sheet.title") : name}
          closeLabel={t("close")}
          open={props.open}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          closeRefusals={refusals}
          onOpenAutoFocus={(event) => focusModalTitle(event, true)}
          onExited={() => {
            setStep("actions");
            setRefusal(null);
            props.onExited();
          }}
          returnFocusTo={props.returnTo}
          halfHeight
        >
          <ReadingBody
            row={row}
            step={step}
            writes={props.writes}
            refusal={refusal}
            onEdit={() => setStep("form")}
            onDelete={() => void remove()}
            onSaved={props.onClose}
          />
        </ResponsiveModal>
      )}
    </PageGuard>
  );
}
