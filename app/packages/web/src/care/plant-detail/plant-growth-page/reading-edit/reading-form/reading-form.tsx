import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { MeasurementRow } from "@pflanzendex/core";
import type { z } from "zod";
import type { ApiError } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { groupNumber, parseNumber } from "@/shared/lib/text-rules/typed-number";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { focusModalTitle } from "@/shared/patterns/responsive/responsive-modal/responsive-modal.focus";
import { Field } from "@/shared/ui/field";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { FormBar } from "@/shared/ui/form-bar";
import { Input } from "@/shared/ui/input";
import { DateField } from "@/shared/ui/input.date-field";
import { RefusalAlert } from "../../../../shared/notices/notices";
import { measurementSchema } from "../../../../shared/schemas";
import type { MeasurementCorrection } from "../../../../shared/api/measurements-api";
import table from "../reading-edit.de.json";

const t = texts(table);
const FORM_ID = "reading-form";

/** The two values a correction changes: checked as the Messen form checks them (US-WAC-01), by the same schema. */
const schema = measurementSchema.pick({ value: true, date: true });
type Fields = z.infer<typeof schema>;

/** The stored value as the keeper types it: a decimal comma, no trailing zero (26 or 26,5). */
const typed = (value: number): string => groupNumber(String(value).replace(".", ","));

const toCorrection = (f: Fields): MeasurementCorrection => ({
  value: parseNumber(f.value),
  date: f.date,
});

/**
 * The form moves into a sheet that is already open, so the sheet's own focus on open is over (SG-SHEET-07): a form that edits
 * stored values takes the focus on its title on a touch device and on its first field with a keyboard.
 */
function useStepFocus() {
  const root = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const dialog = root.current?.closest<HTMLElement>("[role='dialog']");
    if (!dialog) return;
    // The rule of the sheet's own focus on open, given the dialog as the event's target.
    const opened = new Event("focus", { cancelable: true });
    Object.defineProperty(opened, "currentTarget", { value: dialog });
    focusModalTitle(opened, true);
  }, []);
  return root;
}

/**
 * The form "Messung bearbeiten" (US-WAC-08): the value and the date of one saved reading, filled in. Quality, note and photo are
 * not here, the correction leaves them (the operation never takes them). A refusal of the server shows at the form, with the
 * text of its code, and the input stays (P-10). "Sichern" waits until something changes (SG-BTN-05).
 */
export function ReadingForm(props: {
  row: MeasurementRow;
  today: string;
  onSend: (input: MeasurementCorrection) => Promise<ApiError | null>;
  onSaved: () => void;
}) {
  const form = useFieldForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { value: typed(props.row.value), date: props.row.date },
  });
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const root = useStepFocus();
  useUnsavedInput(form.formState.isDirty);
  const submit = form.handleSubmit(async (values) => {
    if (!form.formState.isDirty) return props.onSaved();
    const error = await props.onSend(toCorrection(values));
    setRefusal(error);
    if (error) return;
    // Saved: nothing is unsaved any more while the sheet slides out.
    form.reset(values);
    props.onSaved();
  });
  return (
    <Form {...form}>
      <FormRoot ref={root} id={FORM_ID} aria-label={t("form.title")} onSubmit={submit}>
        <Stack>
          <Field
            control={form.control}
            name="value"
            label={t("form.value")}
            suffix={t("form.unit")}
          >
            {(field) => (
              <Input
                {...field}
                inputMode="decimal"
                grouped
                autoComplete="off"
                placeholder={t("form.placeholder")}
              />
            )}
          </Field>
          <Field control={form.control} name="date" label={t("form.date")}>
            {(field) => <DateField {...field} max={props.today} />}
          </Field>
          {refusal && <RefusalAlert error={refusal} />}
          <FormBar
            formId={FORM_ID}
            needsNetwork
            inactive={!form.formState.isDirty}
            pending={form.formState.isSubmitting}
            confirmName={t("form.saveName")}
          >
            {t("form.save")}
          </FormBar>
        </Stack>
      </FormRoot>
    </Form>
  );
}
