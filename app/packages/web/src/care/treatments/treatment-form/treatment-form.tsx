import { zodResolver } from "@hookform/resolvers/zod";
import { useWatch, type Control } from "react-hook-form";
import { localToday, TREATMENT_LIMITS } from "@pflanzendex/core";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Form, FormField, FormItem, FormRoot, useFieldForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { DateField } from "@/shared/ui/input.date-field";
import { currentTimeZone } from "../../../shared/data";
import { Field } from "@/shared/ui/field";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  toTreatmentInput,
  treatmentDefaults,
  treatmentSchema,
  type TreatmentFields,
} from "../../shared/schemas";
import type { TreatableSpecimen, TreatmentInput } from "../../shared/api/treatments-api";
import { Choice, type FocusRef } from "./treatment-form.choice";
import table from "./treatment-form.de.json";

const ui = texts(table);

/** The reason, the optional agent and the first date of a plan (US-BEH-01); the planning layer shows them as one view. */
export function TermFields({ control }: { control: Control<TreatmentFields> }) {
  return (
    <>
      <Field control={control} name="reason" label={ui("reasonLabel")}>
        {(field) => (
          <Input
            {...field}
            autoComplete="off"
            maxLength={TREATMENT_LIMITS.reason.max}
            placeholder={ui("reasonPlaceholder")}
          />
        )}
      </Field>
      <Field control={control} name="agent" label={ui("agentLabel")} optional>
        {(field) => <Input {...field} autoComplete="off" maxLength={TREATMENT_LIMITS.agent.max} />}
      </Field>
      <Field control={control} name="date" label={ui("dateLabel")}>
        {(field) => <DateField {...field} />}
      </Field>
    </>
  );
}

function BasicFields(props: {
  control: Control<TreatmentFields>;
  specimens: readonly TreatableSpecimen[];
  focusRef: FocusRef;
}) {
  const { control } = props;
  return (
    <>
      <FormField
        control={control}
        name="specimenIds"
        render={({ field }) => (
          <FormItem>
            <Choice specimens={props.specimens} field={field} focusRef={props.focusRef} />
          </FormItem>
        )}
      />
      <TermFields control={control} />
    </>
  );
}

/** "Kur planen": the count and the interval, only while the course is on (US-BEH-01). */
export function CourseFields({ control }: { control: Control<TreatmentFields> }) {
  const isCourse = useWatch({ control, name: "isCourse" });
  return (
    <>
      <FormField
        control={control}
        name="isCourse"
        render={({ field }) => (
          <FormItem>
            <Checkbox
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              checked={field.value}
              onChange={(e) => field.onChange(e.target.checked)}
            >
              {ui("courseLabel")}
            </Checkbox>
          </FormItem>
        )}
      />
      {isCourse && (
        <Columns kind="fields">
          <Field control={control} name="count" label={ui("countLabel")}>
            {(field) => <Input {...field} inputMode="numeric" autoComplete="off" />}
          </Field>
          <Field
            control={control}
            name="intervalDays"
            label={ui("intervalLabel")}
            suffix={ui("intervalSuffix")}
          >
            {(field) => <Input {...field} inputMode="numeric" autoComplete="off" />}
          </Field>
        </Columns>
      )}
    </>
  );
}

/**
 * Form "Behandlung planen" (US-BEH-01): one or several specimens, a reason, an optional agent and the (first) date;
 * with "Kur planen" N dates at T days (default 3 at 7). The date starts at today according to the device's local date
 * (NFR-08). An invalid input focuses the first invalid field; a refusal stays visible and keeps the input (P-10).
 */
export function TreatmentForm(props: {
  specimens: readonly TreatableSpecimen[];
  running: boolean;
  onSend: (input: TreatmentInput) => Promise<boolean>;
  /** Receives the first checkbox, so the empty list of open treatments can move the focus here. */
  focusRef?: React.MutableRefObject<HTMLInputElement | null>;
  /** Specimens that are ticked at the start, e.g. the plant whose layer opened the form (US-QS-23). */
  chosen?: readonly string[];
}) {
  const today = localToday(new Date(), currentTimeZone());
  const form = useFieldForm<TreatmentFields>({
    resolver: zodResolver(treatmentSchema),
    defaultValues: { ...treatmentDefaults(today), specimenIds: [...(props.chosen ?? [])] },
  });
  const isCourse = useWatch({ control: form.control, name: "isCourse" });
  // Typed input asks before the page steps to a neighbour (SG-FORM-06, US-QS-34).
  useUnsavedInput(form.formState.isDirty);
  const submit = form.handleSubmit(async (values) => {
    if (await props.onSend(toTreatmentInput(values)))
      form.reset({ ...values, specimenIds: [...(props.chosen ?? [])], reason: "", agent: "" });
  });
  return (
    <Form {...form}>
      <FormRoot aria-label={ui("formLabel")} onSubmit={submit}>
        <Stack>
          <BasicFields
            control={form.control}
            specimens={props.specimens}
            focusRef={props.focusRef}
          />
          <CourseFields control={form.control} />
          <Button
            type="submit"
            size="touch"
            disabled={props.running || form.formState.isSubmitting}
            needsNetwork
          >
            {isCourse ? ui("submitCourse") : ui("submit")}
          </Button>
        </Stack>
      </FormRoot>
    </Form>
  );
}
