import { zodResolver } from "@hookform/resolvers/zod";
import { localToday } from "@pflanzendex/core";
import { useEffect, useRef, useState } from "react";
import type { FieldErrors, UseFormReturn } from "react-hook-form";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { FormBar } from "@/shared/ui/form-bar";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { currentTimeZone } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { CourseFields, TermFields } from "../../../treatment-form/treatment-form";
import type { TermSuggestions } from "../../../treatment-form/term-suggestions";
import type { TreatableSpecimen, TreatmentInput } from "../../../../shared/api/treatments-api";
import {
  toTreatmentInput,
  treatmentDefaults,
  treatmentSchema,
  type TreatmentFields,
} from "../../../../shared/schemas";
import { SpecimenPicker } from "../specimen-picker/specimen-picker";
import table from "./plan-form.de.json";

const ui = texts(table);

/** The id of the form: the confirming action in the bar of the layer submits it from outside the content (SG-SHEET-04, US-QS-15). */
export const PLAN_FORM_ID = "plan-treatment-form";

/**
 * The bar of the plan (SG-SHEET-04). The loading shape of the layer draws it too, with the save disabled, so the header
 * keeps its height and its title place when the plants arrive (DS-52, US-QS-14).
 */
export function PlanBar(props: { running?: boolean; disabled?: boolean }) {
  return (
    <FormBar
      formId={PLAN_FORM_ID}
      confirmName={ui("saveName")}
      pending={props.running === true}
      disabled={props.disabled === true}
      needsNetwork
    >
      {ui("save")}
    </FormBar>
  );
}

/**
 * The plants of the form and the ones chosen at the start. The plant the address names (US-QS-04) is chosen and stands first,
 * so the keeper sees the choice without scrolling; an id that is not among the plants chooses none. With only one plant and no named one
 * the choice is made (F-0101): the keeper plans for it and need not tick it first. Read once: the address loses the plant when
 * the sheet closes, and the list must not move while it leaves.
 */
function useStart(specimens: readonly TreatableSpecimen[], plant: string | null | undefined) {
  const [first] = useState(plant);
  const named = specimens.find((s) => s.id === first);
  const only = !first && specimens.length === 1 ? specimens[0] : undefined;
  const start = named ?? only;
  return {
    listed: named ? [named, ...specimens.filter((s) => s !== named)] : specimens,
    chosen: start ? [start.id] : [],
    named: named?.id,
  };
}

/**
 * Ticks the named plant once when it arrives after the form opened (a stored list without it, then the fresh one). What the
 * keeper chose stays, and a plant the keeper unticks stays unticked. Without a choice the plant is the start value, so
 * closing asks nothing.
 */
function useLateArrival(form: UseFormReturn<TreatmentFields>, named: string | undefined) {
  const done = useRef(false);
  useEffect(() => {
    if (named === undefined || done.current) return;
    done.current = true;
    const chosen = form.getValues("specimenIds");
    if (chosen.includes(named)) return;
    if (chosen.length === 0) form.resetField("specimenIds", { defaultValue: [named] });
    else form.setValue("specimenIds", [...chosen, named], { shouldDirty: true });
  }, [form, named]);
}

/**
 * The plan of US-BEH-01 inside the layer, one form in one scroll (Q-61): reason, agent, date, the course and then the
 * plants. A refused send shows every error at its field at once.
 */
export function PlanForm(props: {
  specimens: readonly TreatableSpecimen[];
  /** The plant to plan for, chosen at the start (US-QS-04). */
  plant?: string | null;
  /** The keeper's own earlier reasons and agents (Q-63). */
  suggestions?: TermSuggestions;
  running: boolean;
  onSend: (input: TreatmentInput) => Promise<boolean>;
}) {
  const today = localToday(new Date(), currentTimeZone());
  const start = useStart(props.specimens, props.plant);
  const form = useFieldForm<TreatmentFields>({
    resolver: zodResolver(treatmentSchema),
    defaultValues: { ...treatmentDefaults(today), specimenIds: start.chosen },
  });
  useLateArrival(form, start.named);
  useUnsavedInput(form.formState.isDirty);
  const firstPlant = useRef<HTMLInputElement | null>(null);
  // The first wrong field takes the focus (SG-FORM-05). The form library does that for every field above the plants;
  // the list of plants is the last one and has to be told.
  const onInvalid = (errors: FieldErrors<TreatmentFields>) => {
    if (Object.keys(errors).every((name) => name === "specimenIds")) firstPlant.current?.focus();
  };
  const submit = form.handleSubmit((values) => props.onSend(toTreatmentInput(values)), onInvalid);
  return (
    <Form {...form}>
      <FormRoot id={PLAN_FORM_ID} aria-label={ui("formLabel")} onSubmit={submit}>
        <Stack>
          <TermFields control={form.control} suggestions={props.suggestions} />
          <CourseFields control={form.control} />
          <SpecimenPicker control={form.control} specimens={start.listed} focusRef={firstPlant} />
          {/* "Abbrechen" and the save stand in the bar of the layer at every width (SG-SHEET-04): the list of plants is long, and the bar of a dialog stays under it, so the save is always in view. */}
          <PlanBar running={props.running} />
        </Stack>
      </FormRoot>
    </Form>
  );
}
