import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { TreatmentListRow } from "@pflanzendex/core";
import { z } from "zod";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  LayerSheet,
  useLayer,
  useUnsavedInput,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Field } from "@/shared/ui/field";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { FormBar } from "@/shared/ui/form-bar";
import { DateField } from "@/shared/ui/input.date-field";
import { requiredDate } from "@/shared/ui/input.date-schema";
import { RefusalAlert } from "../../../shared/notices/notices";
import table from "../treatment-page.de.json";
import type { useMove } from "./use-move";

const ui = texts(table);
const FORM_ID = "treatment-move-form";

/** The value of `?sheet=` of the form "Termin verschieben". */
export const MOVE_LAYER = "move";

const schema = z.object({ date: requiredDate(ui("move.dateMissing")) });
type Fields = z.infer<typeof schema>;

type Move = ReturnType<typeof useMove>;

/**
 * The one field of "Termin verschieben", filled with the stored date; a past day is allowed, as when planning. "Sichern"
 * waits until the date changes (SG-BTN-05), and a close with a changed date asks first (US-QS-32).
 */
function MoveForm(props: { row: TreatmentListRow; move: Move; onSaved: () => void }) {
  const form = useFieldForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { date: props.row.dueAt },
  });
  useUnsavedInput(form.formState.isDirty);
  const submit = form.handleSubmit(async (values) => {
    if (!form.formState.isDirty) return props.onSaved();
    if (!(await props.move.send(props.row, values.date))) return;
    // Saved: nothing is unsaved any more while the sheet slides out.
    form.reset(values);
    props.onSaved();
  });
  return (
    <Form {...form}>
      <FormRoot id={FORM_ID} aria-label={ui("move.title")} onSubmit={submit}>
        <Stack>
          <Field control={form.control} name="date" label={ui("move.date")}>
            {(field) => <DateField {...field} />}
          </Field>
          {props.move.error && <RefusalAlert error={props.move.error} />}
          <FormBar
            formId={FORM_ID}
            needsNetwork
            inactive={!form.formState.isDirty}
            pending={form.formState.isSubmitting}
            confirmName={ui("move.saveName")}
          >
            {ui("move.save")}
          </FormBar>
        </Stack>
      </FormRoot>
    </Form>
  );
}

/** The sheet "Termin verschieben" (`?sheet=move`) above the page of a treatment (US-BEH-01). */
export function MoveTreatment(props: { row: TreatmentListRow; move: Move }) {
  const { open, closeLayer } = useLayer(MOVE_LAYER);
  const { settle } = props.move;
  useEffect(() => {
    if (!open) settle();
  }, [open, settle]);
  return (
    <LayerSheet id={MOVE_LAYER} title={ui("move.title")} editsStored>
      <MoveForm row={props.row} move={props.move} onSaved={closeLayer} />
    </LayerSheet>
  );
}
