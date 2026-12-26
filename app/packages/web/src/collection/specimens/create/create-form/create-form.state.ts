import { useCallback, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type UseFormReturn } from "react-hook-form";
import { speciesDisplayName, type Species, type Specimen } from "@pflanzendex/core";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useFieldForm } from "@/shared/ui/form";
import { isKeyConflict, todayLocal, type ApiError } from "../../../../shared/data";
import { refusesCatchDate } from "../../../markers/catch-date/catch-date-field/catch-date-field";
import { useToday } from "../../../markers/catch-date/use-today";
import { toCreateInput, type CreateInput } from "../create-input";
import { keepOffer } from "../create-keep/plan-keep";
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
  /** "Änderung sichern" of a key conflict (US-QS-03, #2461): the saved plant takes the form; the text of what is not saved, or `null`. */
  onKeep?: (saved: Specimen, input: CreateInput) => Promise<string | null>;
}) {
  const rule = markerRule(props.siblings);
  const today = useToday();
  const { error, setError, dismiss } = useCreateRefusal(props.errorStart, props.onDismissRefusal);
  const form = useFieldForm<CreateFields>({
    resolver: zodResolver(createSchema(rule)),
    defaultValues: createStart(rule, today),
  });
  const alertText = useRefusal(error, form.setError, fieldsOfRefusal);
  // Editing takes a refusal away, but a key conflict stays until its banner is dismissed: its text says that the change
  // is not saved yet (US-QS-03).
  useEdited(
    form,
    useCallback(() => setError((e) => (e && isKeyConflict(e) ? e : null)), [setError]),
  );
  useUnsavedInput(form.formState.isDirty);
  // The input of the last send: "Änderung sichern" of a key conflict takes it to the saved plant (US-QS-03).
  const [sent, setSent] = useState<CreateInput | null>(null);
  const submit = form.handleSubmit(async (values) => {
    const input = inputOf(form, values, rule.missing);
    setSent(input);
    setError(await props.onSend(input));
  });
  const offer = error && sent ? keepOffer(error, sent, todayLocal()) : null;
  /** Saves the change in the saved plant; on success the banner closes (the create is complete). */
  const keep = async (): Promise<string | null> => {
    if (offer?.kind !== "keep" || !sent || !props.onKeep) return null;
    const problem = await props.onKeep(offer.saved, sent);
    if (problem === null) setError(null);
    return problem;
  };
  return {
    form,
    rule,
    today,
    error,
    alertText,
    dismiss,
    offer,
    keep,
    submit,
    speciesName: speciesDisplayName(props.species),
  };
}
