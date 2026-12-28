import { useEffect, useId } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type UseFormReturn } from "react-hook-form";
import { FormBar } from "@/shared/ui/form-bar";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { FormMoreFields } from "@/shared/ui/form.more-fields";
import { useServerRefusal } from "@/shared/ui/form.server-refusal";
import { FormNotices } from "@/shared/patterns/elements/form-notices/form-notices";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useBufferedInput, type ApiError, type SaveTap } from "../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import { OPTIONAL_FIELDS, OptionalFields, RequiredFields, ZoneField } from "./fields/fields";
import { PotFields } from "./pot-fields/pot-fields";
import { StatusField } from "./status-field/status-field";
import { fieldsOfRow, toChangeInput, type ChangeInput } from "./row-fields";
import table from "../equipment.de.json";
import { EMPTY_FIELDS, equipmentSchema, fieldsOfRefusal, type EquipmentFields } from "../schemas";
import type { EquipmentRow } from "../equipment-api";
import type { EquipmentPrefill } from "../overviews/wishes-view/wishes-api";

/**
 * What the form takes over: "Gekauft" on an equipment wish (US-EQU-08) and, for a lamp that a need names, its light zone
 * (US-EQU-07, US-QS-32). The zone is left out by the wish, so it stays empty there (P-08).
 */
export type EquipmentFill = Omit<EquipmentPrefill, "type"> & {
  /** Empty: the form opens without a kind, as the button "Gerät erfassen" does (US-QS-32). */
  readonly type: EquipmentPrefill["type"] | "";
  readonly lightZoneId?: string | null;
};

/** "Gekauft" on an equipment wish fills the form with what the wish knows (US-EQU-08); the rest stays empty (P-08). */
function usePrefill(
  form: UseFormReturn<EquipmentFields>,
  prefill: EquipmentFill | null | undefined,
) {
  useEffect(() => {
    if (!prefill) return;
    form.reset({
      ...EMPTY_FIELDS,
      // "" opens the form without a kind, as EMPTY_FIELDS does.
      type: prefill.type as EquipmentFields["type"],
      name: prefill.name,
      productId: prefill.productId ?? "",
      priceEur:
        prefill.priceEur === null ? "" : groupNumber(String(prefill.priceEur).replace(".", ",")),
      lightZoneId: prefill.lightZoneId ?? "",
    });
  }, [prefill, form]);
}

const t = texts(table);

/**
 * Saving the form. Typed input that is not saved asks before the layer closes; a save that waits offline is entered, and its
 * delivery empties only a form that still shows what was sent (US-QS-32, US-QS-10).
 */
function useSubmit(
  form: UseFormReturn<EquipmentFields>,
  onSend: (input: ChangeInput, tap: SaveTap) => Promise<boolean>,
  edit: EquipmentRow | undefined,
) {
  const sent = useBufferedInput(JSON.stringify(form.watch()));
  useUnsavedInput(form.formState.isDirty && !sent.buffered);
  return form.handleSubmit(async (values) => {
    const tap = sent.tap();
    if (!(await onSend(toChangeInput(values), tap)) || !tap.stays()) return;
    form.reset(edit ? values : EMPTY_FIELDS);
    sent.onBuffered(false);
  });
}

/**
 * The form to record equipment (US-EQU-01): only type and name are required, the rest stays unknown (P-08). With `edit` it is
 * the form of a change (US-QS-32): the stored record fills it, the kind is fixed, a device shows its state, and the saved
 * form keeps its values.
 */
export function EquipmentForm(props: {
  zones: readonly { zoneId: string; name: string }[];
  /** The stored record that "Bearbeiten" changes. */
  edit?: EquipmentRow;
  /** Set by "Gekauft" on an equipment wish: fills type, name, product id and price (US-EQU-08). */
  prefill?: EquipmentFill | null;
  running: boolean;
  message: string | null;
  error: ApiError | null;
  /** Resolves true when the equipment was saved, so the form can be emptied. `tap` goes to the write (US-QS-10). */
  onSend: (input: ChangeInput, tap: SaveTap) => Promise<boolean>;
}) {
  const formId = useId();
  const { edit } = props;
  const form = useFieldForm<EquipmentFields>({
    resolver: zodResolver(equipmentSchema),
    defaultValues: edit ? fieldsOfRow(edit) : EMPTY_FIELDS,
  });
  const { alertText, alertRef } = useServerRefusal(props.error, form.setError, fieldsOfRefusal);
  usePrefill(form, props.prefill);
  const refused = Object.keys(form.formState.errors).length > 0;
  const pending = props.running || form.formState.isSubmitting;
  const submit = useSubmit(form, props.onSend, edit);
  // No heading here: the layer "Neues Equipment" already names the form (US-QS-24, issue 1032).
  return (
    <section aria-label={t(edit ? "form.editLabel" : "form.label")}>
      <Stack>
        <FormNotices
          message={refused ? null : props.message}
          alertText={alertText}
          alertRef={alertRef}
          onDismiss={props.error?.dismiss}
        />
        <Form {...form}>
          <FormRoot id={formId} onSubmit={submit}>
            <Stack>
              <RequiredFields control={form.control} lockedType={edit !== undefined} />
              {edit?.status ? <StatusField control={form.control} /> : null}
              <ZoneField control={form.control} zones={props.zones} />
              <PotFields control={form.control} />
              <FormMoreFields control={form.control} names={OPTIONAL_FIELDS}>
                <OptionalFields control={form.control} />
              </FormMoreFields>
              {/* The save stands after the last field with "Abbrechen", in the bar of a phone sheet, never in a sticky footer (US-QS-32, SG-SHEET-04, issue 1941). */}
              <FormBar
                formId={formId}
                confirmName={t("form.saveName")}
                pending={pending}
                pendingText={t("form.saving")}
              >
                {t("form.save")}
              </FormBar>
            </Stack>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}
