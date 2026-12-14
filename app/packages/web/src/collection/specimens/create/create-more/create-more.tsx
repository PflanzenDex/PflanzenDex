import type { ReactNode } from "react";
import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";
import { Form } from "@/shared/ui/form";
import { MoreFields } from "@/shared/ui/form.more-fields";
import { CatchDateField } from "../../../markers/catch-date/catch-date-field/catch-date-field";
import { useToday } from "../../../markers/catch-date/use-today";
import type { CreateFields } from "../../model/schemas";
import { CuttingField } from "../create-fields/create-fields";

/**
 * The further fields of step 2 of "Pflanze anlegen" behind "Mehr Angaben", unfolded in place (US-QS-32, F-0194, SG-FORM-04,
 * DS-66): "Das ist ein Steckling" and the catch date with the words of the long form, and `light`, the light need of a
 * species that names a value (Q-119). The group opens by itself and stays open while a field in it holds what the keeper
 * entered or a refusal, so nothing is hidden silently (P-10): a cutting, a changed catch date, an error of the date, or
 * `forced` (a zone the keeper chose). The form is the one of the flow; the group sends nothing itself (`furtherInputOf`).
 */
export function CreateMore(props: {
  form: UseFormReturn<CreateFields>;
  /** The light need field when it sits in the group; `null` when step 2 shows it above (a species without a value). */
  light: ReactNode;
  /** A field of the group outside the form holds input, e.g. a chosen zone. */
  forced: boolean;
}) {
  const { form } = props;
  const today = useToday();
  const cutting = useWatch({ control: form.control, name: "cutting" });
  const { dirtyFields, errors } = useFormState({
    control: form.control,
    name: ["cutting", "catchDate"],
  });
  // The catch date starts as today, so a value alone is no input: only a changed date counts (FR-BES-04).
  const forced =
    props.forced || cutting || Boolean(dirtyFields.catchDate) || Boolean(errors.catchDate);
  return (
    <Form {...form}>
      <MoreFields forced={forced}>
        {props.light}
        <CuttingField control={form.control} />
        <CatchDateField control={form.control} today={today} />
      </MoreFields>
    </Form>
  );
}
