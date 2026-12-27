import { useCallback, useEffect, useId, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type UseFormReturn, type UseFormSetError } from "react-hook-form";
import { texts } from "@/shared/lib/text-rules/texts";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { ApiError } from "../../../shared/data";
import { duplicate } from "../form";
import { MoreDetails } from "../more-details/more-details";
import { RefusalNotice, StepActions, StepNotice } from "../step-parts/step-parts";
import { RejectionReason } from "../../shared/rejection-reason/rejection-reason";
import { NameStepFields, REQUIRED_STEP, TextStepFields } from "../required-fields/required-fields";
import {
  EMPTY_PROPOSAL,
  proposalSchema,
  refusedFields,
  toProposalInput,
  type ProposalFields,
} from "../../shared/schemas";
import table from "./proposal-form.de.json";

const t = texts(table);

/** Hands a server refusal to the form: the fields it names take its message and the focus, otherwise the alert does. */
function useRefusal(error: ApiError | null, refuse: UseFormSetError<ProposalFields>) {
  const alertRef = useRef<HTMLDivElement>(null);
  const namesField = error ? refusedFields(error).length > 0 : false;
  useEffect(() => {
    if (!error) return;
    const named = refusedFields(error);
    named.forEach(({ field, message }, i) =>
      refuse(field, { type: "server", message }, { shouldFocus: i === 0 }),
    );
    if (named.length === 0) alertRef.current?.focus();
  }, [error, refuse]);
  return { alertRef, namesField, existing: error ? duplicate(error) : null };
}

/** The step, the refusal of the last send and the actions of the steps: "Weiter" checks step 1, the send brings step 1 back on a refusal of its fields. */
function useProposalSteps(
  form: UseFormReturn<ProposalFields>,
  props: {
    startStep?: 1 | 2;
    onSend: (input: Record<string, unknown>, clear: () => void) => Promise<ApiError | null>;
  },
) {
  const [error, setError] = useState<ApiError | null>(null);
  const [step, setStep] = useState<1 | 2>(props.startStep ?? 1);
  const submit = form.handleSubmit(async (values) => {
    const refused = await props.onSend(toProposalInput(values), () => setError(null));
    // A refusal of a step-1 field brings that step back, so its field is on screen to take the focus.
    if (refused && refusedFields(refused).some(({ field }) => REQUIRED_STEP.includes(field)))
      setStep(1);
    setError(refused);
  });
  const next = async () => {
    if (await form.trigger([...REQUIRED_STEP], { shouldFocus: true })) setStep(2);
  };
  return { error, step, setStep, submit, next };
}

/**
 * Propose species, the path without AI (FR-KI-05): all required fields from DM-BES-01 in the form. The proposal is
 * visible only to the creator and goes into the review list (FR-BES-11); the UI says so beforehand. A refusal of
 * the server lands on the fields it names (German text by error code, focus on the first); without a field it stays
 * in an alert (P-10). Two steps (US-QS-21): the name and the growth measure, then the two texts and, behind "Mehr Angaben",
 * the optional light and details (US-QS-24). It lives in a layer (`?sheet=propose`, US-QS-21): the layer owns the heading and
 * the way out; its bar holds "Abbrechen" and the one filled action, "Weiter" or "Vorschlag sichern" (SG-SHEET-04).
 */
export function ProposalForm(props: {
  start?: string;
  /**
   * The light zone 2 to 4 the proposal starts with: the zone of the deck that the keeper left to propose a species for it
   * (US-ENT-07, F-0240). It is shown in step 2, where "Mehr Angaben" opens for it; without it the light zone stays unknown (P-08).
   */
  startZone?: number;
  /**
   * The values the form starts with: those of a rejected proposal that the keeper proposes again (US-BES-10). The Latin name
   * is among them, so `start` is not used with it.
   */
  initial?: ProposalFields;
  /** The reason of the rejection, above the form, while the keeper changes what it names (US-BES-10). */
  reason?: string | null;
  onSend: (input: Record<string, unknown>, clear: () => void) => Promise<ApiError | null>;
  onExisting: (id: string) => void;
  /** The step to start on (tests and stories); the form starts on step 1. */
  startStep?: 1 | 2;
}) {
  const formId = useId();
  const form = useFieldForm<ProposalFields>({
    resolver: zodResolver(proposalSchema),
    defaultValues: props.initial ?? {
      ...EMPTY_PROPOSAL,
      latinName: props.start ?? "",
      ...(props.startZone === undefined ? {} : { standardLevel: String(props.startZone) }),
    },
  });
  const { error, step, setStep, submit, next } = useProposalSteps(form, props);
  const { alertRef, namesField, existing } = useRefusal(error, form.setError);
  // Typed input asks before the layer drops it; Back from step 2 goes to step 1 and asks nothing (US-QS-32, SG-NAV-05).
  const toFirst = useCallback(() => setStep(1), [setStep]);
  const { leave } = useUnsavedInput(form.formState.isDirty, step === 2 ? toFirst : null);
  return (
    <section className="min-w-0">
      <Stack>
        {props.reason ? <RejectionReason reason={props.reason} /> : null}
        <StepNotice step={step} />
        <Form {...form}>
          <FormRoot id={formId} onSubmit={submit} aria-label={t("label")}>
            <Columns kind="fields">
              {step === 1 ? (
                <NameStepFields control={form.control} />
              ) : (
                <>
                  <TextStepFields control={form.control} />
                  <MoreDetails control={form.control} />
                </>
              )}
              <RefusalNotice
                error={error}
                namesField={namesField}
                alertRef={alertRef}
                existing={existing}
                onExisting={(id) => leave(() => props.onExisting(id))}
              />
              <StepActions
                step={step}
                formId={formId}
                pending={form.formState.isSubmitting}
                onNext={next}
                onBack={() => setStep(1)}
              />
            </Columns>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}
