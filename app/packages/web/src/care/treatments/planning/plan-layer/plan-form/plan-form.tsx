import { zodResolver } from "@hookform/resolvers/zod";
import { localToday } from "@pflanzendex/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useWatch, type FieldErrors, type UseFormReturn } from "react-hook-form";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { FormBar } from "@/shared/ui/form-bar";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { currentTimeZone } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { CourseFields, TermFields } from "../../../treatment-form/treatment-form";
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

type View = "pick" | "terms";
/** The fields in the order the form asks for them: the first one that fails decides which view opens. */
const ORDER: readonly (keyof TreatmentFields)[] = [
  "specimenIds",
  "reason",
  "agent",
  "date",
  "count",
  "intervalDays",
];
/** The fields of the segment "Termin" (the term and the course). */
const TERMS: readonly (keyof TreatmentFields)[] = [
  "reason",
  "agent",
  "date",
  "count",
  "intervalDays",
];
const viewOf = (field: keyof TreatmentFields): View => (field === "specimenIds" ? "pick" : "terms");

/** The first failing field in the form's order, or none. */
function firstInvalid(errors: FieldErrors<TreatmentFields>): keyof TreatmentFields | null {
  return ORDER.find((name) => errors[name]) ?? null;
}

/**
 * The mark and the count of each segment that holds errors (F-0106, US-QS-32): "Termin, 1 Angabe fehlt" and
 * "Pflanzen (0), 1 Angabe fehlt". A segment without errors gets no mark.
 */
function alertsOf(errors: FieldErrors<TreatmentFields>) {
  const missing = (n: number) =>
    n === 0 ? undefined : ui(n === 1 ? "missing.one" : "missing.other", { count: n });
  return {
    pick: missing(errors.specimenIds ? 1 : 0),
    terms: missing(TERMS.filter((name) => errors[name]).length),
  };
}

/**
 * The view of the form and the focus after a refused save: the view of the first failing field opens and that field
 * takes the focus (P-10). A new object per refusal, so the focus moves on every attempt.
 */
function usePlanView(form: UseFormReturn<TreatmentFields>) {
  const [view, setView] = useState<View>("pick");
  const [refused, setRefused] = useState<{ field: keyof TreatmentFields } | null>(null);
  const firstPlant = useRef<HTMLInputElement | null>(null);
  // A layout effect: the focus moves in the commit that sets the refusal, not a frame later (SC 2.4.3, P-10).
  useLayoutEffect(() => {
    if (!refused) return;
    if (refused.field === "specimenIds") firstPlant.current?.focus();
    else form.setFocus(refused.field);
  }, [refused, form]);
  const onInvalid = (errors: FieldErrors<TreatmentFields>) => {
    const field = firstInvalid(errors);
    if (!field) return;
    setView(viewOf(field));
    setRefused({ field });
  };
  return { view, setView, onInvalid, firstPlant };
}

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
 * The plan of US-BEH-01 inside the layer: two views, the plants (search, location, pages) and the term (reason, agent,
 * date, course). Both stay mounted, so switching views keeps what was typed.
 */
export function PlanForm(props: {
  specimens: readonly TreatableSpecimen[];
  /** The plant to plan for, chosen at the start (US-QS-04). */
  plant?: string | null;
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
  const { view, setView, onInvalid, firstPlant } = usePlanView(form);
  const chosen = useWatch({ control: form.control, name: "specimenIds" });
  const submit = form.handleSubmit((values) => props.onSend(toTreatmentInput(values)), onInvalid);
  return (
    <Form {...form}>
      <FormRoot id={PLAN_FORM_ID} aria-label={ui("formLabel")} onSubmit={submit}>
        <Stack>
          <SegmentedControl
            label={ui("partsLabel")}
            options={[
              { value: "pick", label: ui("parts.pick", { count: chosen.length }) },
              { value: "terms", label: ui("parts.terms") },
            ]}
            value={view}
            onChange={setView}
            alerts={alertsOf(form.formState.errors)}
          />
          {/* Both views stay mounted; the hidden one leaves the page and the accessibility tree. */}
          <div hidden={view !== "pick"} className={cn(view !== "pick" && "hidden")}>
            <SpecimenPicker control={form.control} specimens={start.listed} focusRef={firstPlant} />
          </div>
          <div hidden={view !== "terms"} className={cn(view !== "terms" && "hidden")}>
            <Stack>
              <TermFields control={form.control} />
              <CourseFields control={form.control} />
            </Stack>
          </div>
          {/* "Abbrechen" and the save stand in the bar of the layer at every width (SG-SHEET-04): the list of plants is long, and the bar of a dialog stays under it, so the save is always in view. */}
          <PlanBar running={props.running} />
        </Stack>
      </FormRoot>
    </Form>
  );
}
