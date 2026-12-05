import { useCallback, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type UseFormReturn } from "react-hook-form";
import { speciesDisplayName, type Species } from "@pflanzendex/core";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useFieldForm } from "@/shared/ui/form";
import { isKeyConflict, type ApiError } from "../../../../shared/data";
import { refusesCatchDate } from "../../../markers/catch-date/catch-date-field/catch-date-field";
import { useToday } from "../../../markers/catch-date/use-today";
import { toCreateInput, type CreateInput } from "../create-input";
import { markerRule, type Sibling } from "../../../markers/marker/marker-rule";
import { useEdited, useRefusal } from "../../model/refusal";
import { createSchema, type CreateFields } from "../../model/schemas";
import { createStart } from "../../model/create-start";

/** The fields a refusal points at: the catch date by its detail, a taken marker at the marker (US-BES-02, US-BES-03). */
function fieldsOfRefusal(error: ApiError): (keyof CreateFields)[] {
  if (refusesCatchDate(error)) return ["catchDate"];
  if (error.code === "light_zone.not_found") return ["lightZoneId"];
  return error.code === "specimen.marker_taken" ? ["marker"] : [];
}

/** The input to send; the catch date counts as chosen only when the keeper changed the field (FR-BES-04, #306). */
const inputOf = (
  form: UseFormReturn<CreateFields>,
  values: CreateFields,
  missing: readonly { id: string }[],
) => toCreateInput(values, missing, form.getFieldState("catchDate").isDirty);

/**
 * The refusal the form shows and its close. A key conflict closes with its one control, which frees the key of the create
 * (`release`, US-QS-03); other refusals stay until the keeper acts (P-10).
 */
function useCreateRefusal(start: ApiError | undefined, release: (() => void) | undefined) {
  const [error, setError] = useState<ApiError | null>(start ?? null);
  const dismiss = () => {
    setError(null);
    release?.();
  };
  return { error, setError, dismiss };
}

/**
 * The state of the create form (US-BES-02, US-BES-03): the fields with their marker rule, the refusal and its German text, and
 * the send. Typed input is unsaved input, so closing the sheet asks first (SG-FORM-06, US-QS-32).
 */
export function useCreateFormState(props: {
  species: Species;
  siblings: readonly Sibling[];
  onSend: (input: CreateInput) => Promise<ApiError | null>;
  errorStart?: ApiError;
  onDismissRefusal?: () => void;
  /**
   * What the keeper already entered in the quick flow of "Pflanze anlegen" (step 2) before "Mehr Angaben": the form starts with
   * it, and counts as input a close asks about, as step 2 did (SG-FORM-06).
   */
  start?: CreateFields;
}) {
  const rule = markerRule(props.siblings);
  const today = useToday();
  const { error, setError, dismiss } = useCreateRefusal(props.errorStart, props.onDismissRefusal);
  const base = createStart(rule, today);
  const form = useFieldForm<CreateFields>({
    resolver: zodResolver(createSchema(rule)),
    defaultValues: props.start
      ? { ...base, ...props.start, answers: { ...base.answers, ...props.start.answers } }
      : base,
  });
  const alertText = useRefusal(error, form.setError, fieldsOfRefusal);
  // Editing takes a refusal away, but a key conflict stays until its banner is dismissed: its text says that the change
  // is not saved yet (US-QS-03).
  useEdited(
    form,
    useCallback(() => setError((e) => (e && isKeyConflict(e) ? e : null)), [setError]),
  );
  useUnsavedInput(form.formState.isDirty || props.start !== undefined);
  const submit = form.handleSubmit(async (values) =>
    setError(await props.onSend(inputOf(form, values, rule.missing))),
  );
  return {
    form,
    rule,
    today,
    error,
    alertText,
    dismiss,
    submit,
    speciesName: speciesDisplayName(props.species),
  };
}
